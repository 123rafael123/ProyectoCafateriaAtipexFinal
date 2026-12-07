begin;

-- Normaliza los IDs de instalaciones con columnas UUID o text.
create or replace function public.web_crear_pedido_mesero(
  p_mesa smallint, p_notas text, p_items jsonb, p_solicitud uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pedido public.pedidos%rowtype;
  comprobante jsonb;
begin
  if public.web_rol() is distinct from 'mesero' then raise exception 'Acceso no autorizado'; end if;
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(71890712, hashtext(p_solicitud::text));
  select * into pedido from public.pedidos where solicitud_mesero = p_solicitud;
  if found then
    if pedido.mesero_id is distinct from actor then raise exception 'Solicitud inválida'; end if;
    return jsonb_build_object('code', pedido.codigo, 'total', pedido.total);
  end if;

  perform 1 from public.mesas_web where numero = p_mesa and activa for share;
  if not found then raise exception 'La mesa no está disponible'; end if;
  if char_length(coalesce(p_notas, '')) > 250 then raise exception 'Las notas admiten hasta 250 caracteres'; end if;

  comprobante := public.crear_pedido_web_seguible('Mesa ' || p_mesa, '00000000', 'mesa', p_notas, p_items);
  -- Keep origen=web so the existing stock and ingredient triggers apply.
  update public.pedidos p
  set mesa_numero = p_mesa, mesero_id = actor, solicitud_mesero = p_solicitud, cliente_telefono = null
  from public.seguimiento_web s
  where s.token = (comprobante->>'token')::uuid and s.pedido_id::text = p.id::text
  returning p.* into pedido;
  if not found then raise exception 'No se pudo registrar el pedido'; end if;

  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values (actor, 'pedido_mesero_creado', 'pedidos', pedido.id::text, jsonb_build_object('mesa',p_mesa));
  return jsonb_build_object('code', pedido.codigo, 'total', pedido.total);
end $$;

create or replace function public.web_items_pedido_mesero(p_pedido uuid)
returns setof public.pedido_items_web
language sql stable security definer set search_path = '' as $$
  select item.*
  from public.pedido_items_web item
  join public.pedidos p on item.pedido_id::text = p.id::text
  where public.web_rol() = 'mesero' and p.id = p_pedido and p.tipo_entrega = 'mesa'
    and (p.estado in ('recibido','preparando','listo') or
         (p.estado = 'entregado' and p.created_at >= now() - interval '24 hours'))
  order by item.id
$$;

notify pgrst, 'reload schema';

commit;
