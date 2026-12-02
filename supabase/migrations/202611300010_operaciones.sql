alter table public.perfiles_web add column if not exists email text;
update public.perfiles_web p set email = u.email from auth.users u
where p.user_id = u.id and p.email is null;
grant select, insert on public.perfiles_web to service_role;

create function public.web_registrar_invitacion(p_actor uuid, p_usuario uuid, p_nombre text, p_email text, p_rol text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.perfiles_web where user_id = p_actor and activo and rol = 'admin' for share;
  if not found then raise exception 'Se requiere un administrador activo'; end if;
  insert into public.perfiles_web(user_id, nombre, email, rol, activo)
  values(p_usuario, p_nombre, p_email, p_rol, true);
  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values(p_actor, 'usuario_invitado', 'perfiles_web', p_usuario::text, jsonb_build_object('rol', p_rol));
end $$;
revoke execute on function public.web_registrar_invitacion(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.web_registrar_invitacion(uuid,uuid,text,text,text) to service_role;

create function public.web_proteger_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.rol = 'admin' and old.activo and (not new.activo or new.rol <> 'admin') then
    perform pg_advisory_xact_lock(7083, 1);
    if not exists (select 1 from public.perfiles_web
                   where rol = 'admin' and activo and user_id <> old.user_id) then
      raise exception 'Debe quedar al menos un administrador activo';
    end if;
  end if;
  return new;
end $$;
create trigger perfiles_proteger_admin before update on public.perfiles_web
for each row execute function public.web_proteger_admin();
revoke update on public.perfiles_web from authenticated;
grant update(activo) on public.perfiles_web to authenticated;
revoke delete on public.productos, public.promociones_web from anon, authenticated;
create function public.web_auditar_acceso_equipo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values(auth.uid(), case when new.activo then 'acceso_reactivado' else 'acceso_revocado' end,
    'perfiles_web', new.user_id::text, jsonb_build_object('rol', new.rol));
  return new;
end $$;
create trigger perfiles_historial_acceso after update of activo on public.perfiles_web
for each row when (old.activo is distinct from new.activo)
execute function public.web_auditar_acceso_equipo();

create function public.web_auditar_campo_operativo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare campo text := tg_argv[0];
begin
  if (to_jsonb(old)->campo) is distinct from (to_jsonb(new)->campo) then
    insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
    values(auth.uid(), 'cambio_' || campo, tg_table_name, new.id::text,
      jsonb_build_object('antes', to_jsonb(old)->campo, 'despues', to_jsonb(new)->campo));
  end if;
  return new;
end $$;
create or replace trigger historial_visible_producto_web after update of activo on public.productos
for each row execute function public.web_auditar_campo_operativo('activo');
create trigger promociones_historial_activo after update of activo on public.promociones_web
for each row execute function public.web_auditar_campo_operativo('activo');

create table public.ingredientes_web (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(trim(nombre)) > 0),
  unidad text not null check (unidad in ('g','ml','unidad')),
  stock numeric(14,3) not null check (stock >= 0)
);
create table public.recetas_web (
  producto_id uuid not null references public.productos(id),
  extra_id text not null default '',
  ingrediente_id uuid not null references public.ingredientes_web(id),
  cantidad numeric(12,3) not null check (cantidad > 0),
  primary key (producto_id, extra_id, ingrediente_id)
);
alter table public.ingredientes_web enable row level security;
alter table public.recetas_web enable row level security;
grant select, insert, update on public.ingredientes_web to authenticated;
grant select, insert, update, delete on public.recetas_web to authenticated;
create policy ingredientes_admin on public.ingredientes_web for all to authenticated
using (public.web_rol() = 'admin') with check (public.web_rol() = 'admin');
create policy recetas_admin on public.recetas_web for all to authenticated
using (public.web_rol() = 'admin') with check (public.web_rol() = 'admin');
create trigger ingredientes_historial_stock after update of stock on public.ingredientes_web
for each row execute function public.web_auditar_campo_operativo('stock');

create function public.web_consumir_ingredientes(p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare consumo record;
begin
  for consumo in
    select r.ingrediente_id, sum(r.cantidad * (item->>'cantidad')::integer * factor.porciones) as cantidad
    from jsonb_array_elements(p_items) item
    join public.recetas_web r on r.producto_id::text = item->>'producto_id'
    cross join lateral (
      select 1 as porciones where r.extra_id = ''
      union all
      select case when r.extra_id = 'azucar' and (extra->>'id') ~ '^azucar_[2-5]$'
                  then right(extra->>'id', 1)::integer else 1 end
      from jsonb_array_elements(coalesce(item->'extras', '[]'::jsonb)) extra
      where r.extra_id <> '' and (extra->>'id' = r.extra_id or
        (r.extra_id = 'azucar' and (extra->>'id') ~ '^azucar_[2-5]$' and not exists (
          select 1 from public.recetas_web especifica where especifica.producto_id = r.producto_id
            and especifica.ingrediente_id = r.ingrediente_id and especifica.extra_id = extra->>'id'
        )))
    ) factor
    group by r.ingrediente_id order by r.ingrediente_id
  loop
    update public.ingredientes_web set stock = stock - consumo.cantidad
    where id = consumo.ingrediente_id and stock >= consumo.cantidad;
    if not found then
      raise exception 'Stock insuficiente de %',
        (select nombre from public.ingredientes_web where id = consumo.ingrediente_id);
    end if;
  end loop;
end $$;

create function public.web_ingredientes_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.web_consumir_ingredientes(coalesce((
    select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'cantidad', cantidad, 'extras', extras_web))
    from public.pedido_items_web where pedido_id = new.id::text
  ), '[]'::jsonb));
  return new;
end $$;
create trigger ingredientes_al_preparar after update of estado on public.pedidos
for each row when (old.origen = 'web' and old.estado = 'recibido' and new.estado = 'preparando')
execute function public.web_ingredientes_pedido();

alter function public.registrar_venta_pos(jsonb,text) rename to web_registrar_venta_pos_base;
revoke execute on function public.web_registrar_venta_pos_base(jsonb,text) from public, anon, authenticated;
create function public.registrar_venta_pos(p_items jsonb, p_metodo_pago text default 'efectivo')
returns text language plpgsql security definer set search_path = '' as $$
declare venta text;
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then
    raise exception 'Acceso no autorizado';
  end if;
  if p_metodo_pago is null or p_metodo_pago not in ('efectivo','qr','tarjeta','transferencia') then
    raise exception 'Método de pago inválido';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Formato de venta inválido'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) item
             where coalesce((item->>'cantidad')::integer, 0) not between 1 and 99
                or coalesce(item->'extras','[]'::jsonb) <> '[]'::jsonb) then
    raise exception 'Artículos de caja inválidos';
  end if;
  venta := public.web_registrar_venta_pos_base(
    (select coalesce(jsonb_agg(item order by item->>'producto_id'), '[]'::jsonb)
     from jsonb_array_elements(p_items) item), p_metodo_pago);
  perform public.web_consumir_ingredientes(p_items);
  return venta;
end $$;
revoke execute on function public.registrar_venta_pos(jsonb,text) from public, anon;
grant execute on function public.registrar_venta_pos(jsonb,text) to authenticated;
revoke execute on function public.web_consumir_ingredientes(jsonb) from public, anon, authenticated;

create table public.turnos_caja_web (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.perfiles_web(user_id),
  abre_en timestamptz not null default now(),
  cierra_en timestamptz,
  fondo numeric(12,2) not null check (fondo >= 0),
  efectivo_contado numeric(12,2) check (efectivo_contado >= 0),
  efectivo_esperado numeric(12,2),
  diferencia numeric(12,2),
  motivo text,
  totales jsonb
);
create unique index turno_abierto_vendedor on public.turnos_caja_web(vendedor_id) where cierra_en is null;
alter table public.turnos_caja_web enable row level security;
grant select on public.turnos_caja_web to authenticated;
create policy turnos_equipo on public.turnos_caja_web for select to authenticated
using (public.web_rol() = 'admin' or (public.web_rol() = 'vendedor' and vendedor_id = auth.uid()));
alter table public.ventas add column turno_id uuid references public.turnos_caja_web(id);
create index ventas_turno_idx on public.ventas(turno_id);

create function public.web_asociar_turno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.vendedor_id is not null then
    perform pg_advisory_xact_lock(7084, hashtext(new.vendedor_id::text));
    select id into new.turno_id from public.turnos_caja_web
    where vendedor_id = new.vendedor_id and cierra_en is null;
  end if;
  return new;
end $$;
create trigger ventas_asociar_turno before insert on public.ventas
for each row execute function public.web_asociar_turno();

create function public.web_turno_caja(p_accion text, p_monto numeric, p_motivo text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  turno public.turnos_caja_web%rowtype;
  resumen jsonb;
  esperado numeric(12,2);
  monto numeric(12,2);
  diferencia numeric(12,2);
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  if p_monto is null or p_monto < 0 or p_monto >= 10000000000 then raise exception 'Monto inválido'; end if;
  monto := p_monto;
  perform pg_advisory_xact_lock(7084, hashtext(auth.uid()::text));
  select * into turno from public.turnos_caja_web where vendedor_id = auth.uid() and cierra_en is null;
  if p_accion = 'abrir' then
    if turno.id is not null then raise exception 'Ya tienes un turno abierto'; end if;
    insert into public.turnos_caja_web(vendedor_id, fondo) values(auth.uid(), monto) returning * into turno;
  elsif p_accion = 'cerrar' then
    if turno.id is null then raise exception 'No tienes un turno abierto'; end if;
    select coalesce(jsonb_object_agg(metodo_pago, total), '{}'::jsonb) into resumen
    from (select metodo_pago, sum(total) as total from public.ventas
          where turno_id = turno.id and estado = 'completada' group by metodo_pago) t;
    esperado := turno.fondo + coalesce((resumen->>'efectivo')::numeric, 0);
    diferencia := monto - esperado;
    if diferencia <> 0 and nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la diferencia'; end if;
    update public.turnos_caja_web set cierra_en = now(), efectivo_contado = monto, efectivo_esperado = esperado,
      diferencia = monto - esperado, motivo = nullif(trim(p_motivo), ''), totales = resumen
    where id = turno.id returning * into turno;
  else
    raise exception 'Acción inválida';
  end if;
  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values(auth.uid(), 'turno_' || p_accion, 'turnos_caja_web', turno.id::text, to_jsonb(turno));
  return turno.id;
end $$;
revoke execute on function public.web_turno_caja(text,numeric,text) from public, anon;
grant execute on function public.web_turno_caja(text,numeric,text) to authenticated;
-- Los pedidos web se descuentan del inventario una sola vez, al empezar a prepararlos.
create or replace function public.web_descontar_stock_al_preparar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  tiene_detalle boolean := false;
begin
  if (old.estado = 'recibido' and new.estado = 'cancelado')
     or (old.estado = 'preparando' and new.estado = 'listo')
     or (old.estado = 'listo' and new.estado = 'entregado') then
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
    where id::text = item.producto_id
-- Un producto retirado puede seguir en un pedido ya aceptado.
      and stock >= item.cantidad;

    if not found then
      raise exception 'Stock insuficiente o producto no disponible: %', item.nombre;
    end if;
  end loop;

  if not tiene_detalle then
    raise exception 'El pedido no tiene productos registrados';
  end if;
  return new;
end $$;
