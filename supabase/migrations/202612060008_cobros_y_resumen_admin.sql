begin;

alter table public.ventas add column pedido_id uuid unique references public.pedidos(id);
update public.ventas set pedido_id = pedido_kiosco_id where pedido_kiosco_id is not null;
create index ventas_completadas_fecha_idx on public.ventas(fecha) where estado = 'completada';

create or replace function public.web_asociar_turno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.vendedor_id is not null then
    perform pg_advisory_xact_lock(7084, hashtext(new.vendedor_id::text));
    select id into new.turno_id from public.turnos_caja_web
    where vendedor_id = new.vendedor_id and cierra_en is null;
    if new.estado = 'completada' and new.turno_id is null then
      raise exception 'Abre un turno de caja para registrar la venta';
    end if;
  end if;
  return new;
end $$;

create view public.web_pedidos_pendientes_cobro with (security_invoker = true) as
select p.* from public.pedidos p
where public.web_rol() in ('admin', 'vendedor')
  and p.pagado_en is null and p.estado <> 'cancelado' and p.total is not null
  and exists (select 1 from public.pedido_items_web i where i.pedido_id::text = p.id::text);
revoke all on public.web_pedidos_pendientes_cobro from public, anon;
grant select on public.web_pedidos_pendientes_cobro to authenticated;

create function public.web_cobrar_pedido(p_pedido uuid, p_metodo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pedido public.pedidos%rowtype;
  venta uuid;
begin
  if actor is null or coalesce(public.web_rol(), '') not in ('admin', 'vendedor') then
    raise exception 'Acceso no autorizado';
  end if;
  if coalesce(p_metodo, '') not in ('efectivo', 'qr', 'tarjeta', 'transferencia') then
    raise exception 'Método inválido';
  end if;

  select * into pedido from public.pedidos where id = p_pedido for update;
  if not found or pedido.estado = 'cancelado' then raise exception 'Pedido no disponible'; end if;
  select id into venta from public.ventas where pedido_id = p_pedido;
  if found then return venta; end if;
  if pedido.pagado_en is not null then raise exception 'El pedido ya figura como pagado'; end if;
  if pedido.total is null or pedido.total < 0 then raise exception 'El pedido tiene un total inválido'; end if;

  -- El cierre de caja y el trigger de ventas usan el mismo bloqueo por cajero.
  perform pg_advisory_xact_lock(7084, hashtext(actor::text));
  if not exists (select 1 from public.turnos_caja_web where vendedor_id = actor and cierra_en is null) then
    raise exception 'Abre un turno de caja para cobrar el pedido';
  end if;

  insert into public.ventas(vendedor_id, total, metodo_pago, estado, fecha, pedido_id, pedido_kiosco_id)
  values (actor, pedido.total, p_metodo, 'completada', clock_timestamp(), p_pedido,
          case when pedido.origen = 'kiosco' then p_pedido end)
  returning id into venta;

  insert into public.venta_items_web(venta_id, producto_id, nombre, cantidad, precio_unitario, extras_web)
  select venta, producto_id::uuid, nombre, cantidad, precio_unitario, coalesce(extras_web, '[]'::jsonb)
    from public.pedido_items_web where pedido_id::text = p_pedido::text;
  if not found then raise exception 'El pedido no tiene artículos'; end if;

  update public.pedidos set pagado_en = clock_timestamp(), metodo_pago_kiosco = p_metodo where id = p_pedido;
  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values (actor, case when pedido.origen = 'kiosco' then 'cobro_kiosco' else 'cobro_pedido' end,
          'pedidos', p_pedido::text,
          jsonb_build_object('venta_id', venta, 'total', pedido.total, 'metodo_pago', p_metodo,
                             'origen', pedido.origen, 'tipo_entrega', pedido.tipo_entrega));
  return venta;
end $$;

create or replace function public.cobrar_pedido_kiosco(p_pedido uuid, p_metodo text)
returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.pedidos where id = p_pedido and origen = 'kiosco') then
    raise exception 'Pedido no disponible';
  end if;
  return public.web_cobrar_pedido(p_pedido, p_metodo);
end $$;

create function public.web_proteger_cobro_pedido()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.pagado_en is not null and new.estado = 'cancelado' then
    raise exception 'El pedido ya fue cobrado';
  end if;
  return new;
end $$;
create trigger a_proteger_cobro_pedido before update of estado on public.pedidos
for each row when (old.estado is distinct from new.estado)
execute function public.web_proteger_cobro_pedido();

create function public.web_resumen_caja()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  hoy date := (now() at time zone 'America/La_Paz')::date;
  resultado jsonb;
begin
  if public.web_rol() is distinct from 'admin' then raise exception 'Acceso no autorizado'; end if;
  with metodos as (
    select coalesce(nullif(metodo_pago, ''), 'sin_metodo') as metodo, sum(total) as monto
    from public.ventas where estado = 'completada'
      and fecha >= (hoy::timestamp at time zone 'America/La_Paz')
      and fecha < ((hoy + 1)::timestamp at time zone 'America/La_Paz')
    group by 1
  ), pendientes as (
    select count(*) as cantidad, coalesce(sum(total), 0) as monto
    from public.web_pedidos_pendientes_cobro
  )
  select jsonb_build_object('fecha', hoy, 'cobrado', coalesce((select sum(monto) from metodos), 0),
    'metodos', coalesce((select jsonb_object_agg(metodo, monto) from metodos), '{}'::jsonb),
    'pendiente', pendientes.monto, 'pedidos_pendientes', pendientes.cantidad)
  into resultado from pendientes;
  return resultado;
end $$;

create function public.web_previsualizar_mi_caja()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'metodos', totales.metodos, 'efectivo_esperado',
                           t.fondo + coalesce((totales.metodos->>'efectivo')::numeric, 0))
  from public.turnos_caja_web t
  cross join lateral (
    select coalesce(jsonb_object_agg(metodo_pago, monto), '{}'::jsonb) as metodos
    from (
      select metodo_pago, sum(total) as monto from public.ventas
      where turno_id = t.id and estado = 'completada' and metodo_pago is not null group by metodo_pago
    ) m
  ) totales
  where t.vendedor_id = auth.uid() and t.cierra_en is null and public.web_rol() in ('admin', 'vendedor')
$$;

revoke execute on function public.web_cobrar_pedido(uuid,text), public.web_resumen_caja(), public.web_previsualizar_mi_caja() from public, anon;
grant execute on function public.web_cobrar_pedido(uuid,text), public.web_resumen_caja(), public.web_previsualizar_mi_caja() to authenticated;
notify pgrst, 'reload schema';

commit;
