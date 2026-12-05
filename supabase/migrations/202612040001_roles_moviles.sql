begin;

alter table public.perfiles_web drop constraint if exists perfiles_web_rol_check;
alter table public.perfiles_web add constraint perfiles_web_rol_check
  check (rol in ('comprador','vendedor','admin','mesero','delivery'));

alter table public.pedidos
  add column if not exists repartidor_id uuid references auth.users(id) on delete set null,
  add column if not exists direccion_entrega text;

create index if not exists pedidos_delivery_asignados_idx
  on public.pedidos(repartidor_id, created_at desc)
  where tipo_entrega = 'delivery';

create or replace function public.web_registrar_auditoria(
  p_accion text, p_entidad text, p_entidad_id text default null, p_detalle jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor','mesero','delivery')
     or p_accion is distinct from 'inicio_sesion' or p_entidad is distinct from 'sesion' then
    raise exception 'Evento no autorizado';
  end if;
  insert into public.auditoria_web(actor_id,accion,entidad,detalle)
  values(auth.uid(),'inicio_sesion','sesion','{"canal":"web","origen":"cliente"}');
end $$;

create or replace function public.web_pedidos_mesero()
returns table (
  id uuid, codigo text, cliente_nombre text, notas text, origen text, tipo_entrega text,
  total numeric, estado text, created_at timestamptz, mesa_numero smallint, pagado_en timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.codigo, p.cliente_nombre, p.notas, p.origen, p.tipo_entrega,
         p.total, p.estado, p.created_at, p.mesa_numero, p.pagado_en
  from public.pedidos p
  where public.web_rol() = 'mesero' and p.tipo_entrega = 'mesa'
    and (p.estado in ('recibido','preparando','listo') or
         (p.estado = 'entregado' and p.created_at >= now() - interval '24 hours'))
  order by p.created_at desc, p.id
$$;

create or replace function public.web_items_pedido_mesero(p_pedido uuid)
returns setof public.pedido_items_web
language sql stable security definer set search_path = '' as $$
  select item.*
  from public.pedido_items_web item
  join public.pedidos p on item.pedido_id = p.id::text
  where public.web_rol() = 'mesero' and p.id = p_pedido and p.tipo_entrega = 'mesa'
    and (p.estado in ('recibido','preparando','listo') or
         (p.estado = 'entregado' and p.created_at >= now() - interval '24 hours'))
  order by item.id
$$;

create or replace function public.web_avanzar_pedido_mesero(p_pedido uuid, p_estado text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.web_rol() is distinct from 'mesero' then raise exception 'Acceso no autorizado'; end if;
  if p_estado is distinct from 'entregado' then raise exception 'Estado no permitido para mesero'; end if;
  update public.pedidos
  set estado = 'entregado'
  where id = p_pedido and tipo_entrega = 'mesa' and estado = 'listo'
    and (origen is distinct from 'kiosco' or pagado_en is not null);
  if not found then raise exception 'El pedido de mesa ya no está listo para servir'; end if;
end $$;

create or replace function public.web_pedidos_delivery()
returns table (
  id uuid, codigo text, cliente_nombre text, cliente_telefono text, notas text, origen text,
  tipo_entrega text, total numeric, estado text, created_at timestamptz, direccion_entrega text, repartidor_id uuid
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.codigo, p.cliente_nombre,
         case when p.estado <> 'entregado' then p.cliente_telefono end,
         case when p.estado <> 'entregado' then p.notas end,
         p.origen, p.tipo_entrega, p.total, p.estado, p.created_at,
         case when p.estado <> 'entregado' then p.direccion_entrega end, p.repartidor_id
  from public.pedidos p
  where public.web_rol() = 'delivery' and p.repartidor_id = auth.uid() and p.tipo_entrega = 'delivery'
    and (p.estado in ('recibido','preparando','listo','en_camino') or
         (p.estado = 'entregado' and p.created_at >= now() - interval '24 hours'))
  order by p.created_at desc, p.id
$$;

create or replace function public.web_avanzar_pedido_delivery(p_pedido uuid, p_estado text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.web_rol() is distinct from 'delivery' then raise exception 'Acceso no autorizado'; end if;
  if p_estado is null or p_estado not in ('en_camino','entregado') then
    raise exception 'Estado no permitido para delivery';
  end if;
  update public.pedidos
  set estado = p_estado
  where id = p_pedido and tipo_entrega = 'delivery' and repartidor_id = auth.uid()
    and ((estado = 'listo' and p_estado = 'en_camino') or (estado = 'en_camino' and p_estado = 'entregado'));
  if not found then raise exception 'La entrega ya no está disponible para este cambio'; end if;
end $$;

create or replace function public.web_repartidores_activos()
returns table (user_id uuid, nombre text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.nombre from public.perfiles_web p
  where public.web_rol() in ('admin','vendedor') and p.rol = 'delivery' and p.activo
  order by p.nombre, p.user_id
$$;

create or replace function public.web_asignar_delivery(
  p_pedido uuid, p_repartidor uuid, p_direccion text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  pedido public.pedidos%rowtype;
  direccion text;
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  perform 1 from public.perfiles_web
  where user_id = p_repartidor and rol = 'delivery' and activo for share;
  if not found then raise exception 'Elige un repartidor activo'; end if;

  select * into pedido from public.pedidos
  where id = p_pedido and tipo_entrega in ('recoger','delivery') and origen is distinct from 'kiosco'
    and estado in ('recibido','preparando','listo') for update;
  if not found then raise exception 'Este pedido no está disponible para delivery'; end if;

  direccion := coalesce(nullif(btrim(p_direccion), ''), pedido.direccion_entrega);
  if direccion is null or char_length(btrim(direccion)) not between 1 and 250 then
    raise exception 'Ingresa una dirección de entrega válida (hasta 250 caracteres)';
  end if;

  update public.pedidos set tipo_entrega = 'delivery', repartidor_id = p_repartidor, direccion_entrega = direccion
  where id = pedido.id;
  if pedido.repartidor_id is distinct from p_repartidor or pedido.direccion_entrega is distinct from direccion then
    insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
    values (auth.uid(), 'delivery_asignado', 'pedidos', pedido.id::text,
      jsonb_build_object('repartidor_anterior', pedido.repartidor_id, 'repartidor', p_repartidor));
  end if;
end $$;

-- Preserve stock deduction and accept the two delivery transitions without another deduction.
create or replace function public.web_descontar_stock_al_preparar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  item record;
  tiene_detalle boolean := false;
begin
  if (old.estado = 'recibido' and new.estado = 'cancelado')
     or (old.estado = 'preparando' and new.estado = 'listo')
     or (old.estado = 'listo' and new.estado = 'entregado' and old.tipo_entrega is distinct from 'delivery')
     or (old.tipo_entrega = 'delivery' and old.repartidor_id is not null and (
       (old.estado = 'listo' and new.estado = 'en_camino')
       or (old.estado = 'en_camino' and new.estado = 'entregado')
     )) then
    return new;
  end if;
  if old.estado <> 'recibido' or new.estado is distinct from 'preparando' then
    raise exception 'Cambio de estado no permitido para este pedido';
  end if;
  for item in
    select producto_id, min(nombre) as nombre, sum(cantidad) as cantidad
    from public.pedido_items_web
    where pedido_id = old.id::text
    group by producto_id
    order by producto_id
  loop
    tiene_detalle := true;
    update public.productos
    set stock = stock - item.cantidad
    where id::text = item.producto_id and stock >= item.cantidad;
    if not found then
      raise exception 'Stock insuficiente o producto no disponible: %', item.nombre;
    end if;
  end loop;
  if not tiene_detalle then raise exception 'El pedido no tiene productos registrados'; end if;
  return new;
end $$;

-- Keep direct table access unchanged; new roles operate through these scoped functions.
revoke execute on function
  public.web_pedidos_mesero(), public.web_items_pedido_mesero(uuid),
  public.web_avanzar_pedido_mesero(uuid,text), public.web_pedidos_delivery(),
  public.web_avanzar_pedido_delivery(uuid,text), public.web_repartidores_activos(),
  public.web_asignar_delivery(uuid,uuid,text)
from public, anon;

grant execute on function
  public.web_pedidos_mesero(), public.web_items_pedido_mesero(uuid),
  public.web_avanzar_pedido_mesero(uuid,text), public.web_pedidos_delivery(),
  public.web_avanzar_pedido_delivery(uuid,text), public.web_repartidores_activos(),
  public.web_asignar_delivery(uuid,uuid,text)
to authenticated;

notify pgrst, 'reload schema';
commit;
