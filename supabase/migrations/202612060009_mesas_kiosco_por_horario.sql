begin;

create function public.web_mesas_kiosco()
returns table (numero smallint, capacidad smallint, estado text, hasta timestamptz, proxima_reserva timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.numero, m.capacidad,
    case when coalesce(r.ocupada, false) or p.activo then 'ocupada'
         when r.fin is not null then 'reservada' else 'libre' end,
    case when not coalesce(r.ocupada, false) and not p.activo then r.fin end,
    r.proxima
  from public.mesas_web m
  cross join lateral (
    select bool_or(r.ocupada) as ocupada,
      max(r.fin) filter (where r.inicio <= statement_timestamp() and r.fin > statement_timestamp()) as fin,
      min(r.inicio) filter (where r.inicio > statement_timestamp()) as proxima
    from public.reservas_mesas_web r
    where m.numero = any(r.mesas) and r.liberada is null
      and (to_jsonb(r)->>'estado') is distinct from 'cancelada'
  ) r
  cross join lateral (
    select exists (
      select 1 from public.pedidos p where p.mesa_numero = m.numero and p.tipo_entrega = 'mesa'
        and p.estado in ('recibido', 'preparando', 'listo')
    ) as activo
  ) p
  where m.activa
  order by m.numero
$$;

revoke execute on function public.web_mesas_kiosco() from public;
grant execute on function public.web_mesas_kiosco() to anon, authenticated;

create or replace function public.crear_pedido_kiosco(
  p_tipo_entrega text, p_mesa integer, p_items jsonb, p_solicitud uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  comprobante jsonb;
  pedido uuid;
  estado_mesa text;
begin
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  if p_tipo_entrega is null or p_tipo_entrega not in ('mesa','recoger') then raise exception 'Elige un tipo de entrega'; end if;
  perform pg_advisory_xact_lock(61890712, hashtext(p_solicitud::text));
  select id into pedido from public.pedidos where solicitud_kiosco = p_solicitud;

  if pedido is null then
    if p_tipo_entrega = 'mesa' then
      if p_mesa is null or p_mesa not between 1 and 999 then raise exception 'Elige una mesa para comer aquí'; end if;
      -- Comparte el bloqueo con las reservas web y móvil y con otros kioscos.
      perform pg_advisory_xact_lock(61890711);
      perform 1 from public.mesas_web where activa and numero = p_mesa for share;
      if not found then raise exception 'La mesa no está disponible'; end if;
      select estado into estado_mesa from public.web_mesas_kiosco() where numero = p_mesa;
      if estado_mesa is distinct from 'libre' then raise exception 'La mesa ya está ocupada o reservada'; end if;
    elsif p_mesa is not null then
      raise exception 'Los pedidos para llevar no usan mesa';
    end if;

    comprobante := public.crear_pedido_web_seguible('Cliente kiosco','00000000',p_tipo_entrega,null,p_items);
    update public.pedidos p set origen='kiosco', solicitud_kiosco=p_solicitud, cliente_telefono=null, mesa_numero=p_mesa
    from public.seguimiento_web s
    where s.token=(comprobante->>'token')::uuid and s.pedido_id::text=p.id::text
    returning p.id into pedido;
    if pedido is null then raise exception 'No se pudo registrar el pedido del kiosco'; end if;
  end if;
  return (select jsonb_build_object('code',codigo,'total',total) from public.pedidos where id=pedido);
end $$;

notify pgrst,'reload schema';
commit;
