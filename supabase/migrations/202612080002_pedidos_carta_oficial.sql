begin;

create table public.solicitudes_carta_web (
  solicitud uuid primary key,
  pedido_id uuid not null unique references public.pedidos(id) on delete cascade,
  token uuid not null references public.seguimiento_web(token) on delete cascade
);
alter table public.solicitudes_carta_web enable row level security;
revoke all on public.solicitudes_carta_web from public, anon, authenticated;

create function public.web_enviar_pedido_carta(
  p_cliente_nombre text, p_cliente_telefono text, p_tipo_entrega text, p_notas text,
  p_items jsonb, p_solicitud uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  respuesta jsonb;
  pedido uuid;
begin
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(61890731, hashtext(p_solicitud::text));
  select jsonb_build_object('code', p.codigo, 'token', s.token, 'total', p.total) into respuesta
  from public.solicitudes_carta_web s join public.pedidos p on p.id = s.pedido_id
  where s.solicitud = p_solicitud;
  if found then return respuesta; end if;

  if char_length(coalesce(p_cliente_nombre, '')) > 100 or
     char_length(coalesce(p_cliente_telefono, '')) > 30 or
     char_length(coalesce(p_notas, '')) > 320 then
    raise exception 'Los datos del pedido son demasiado largos';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Pedido inválido'; end if;
  if jsonb_array_length(p_items) not between 1 and 40 then raise exception 'El pedido debe tener entre 1 y 40 líneas'; end if;

  respuesta := public.crear_pedido_web_seguible(p_cliente_nombre, p_cliente_telefono, p_tipo_entrega, p_notas, p_items);
  select p.id, respuesta || jsonb_build_object('total', p.total) into strict pedido, respuesta
  from public.seguimiento_web s join public.pedidos p on p.id::text = s.pedido_id::text
  where s.token = (respuesta->>'token')::uuid;
  insert into public.solicitudes_carta_web(solicitud, pedido_id, token)
  values (p_solicitud, pedido, (respuesta->>'token')::uuid);
  return respuesta;
end;
$$;

revoke execute on function public.web_enviar_pedido_carta(text,text,text,text,jsonb,uuid) from public;
grant execute on function public.web_enviar_pedido_carta(text,text,text,text,jsonb,uuid) to anon, authenticated;

update public.promociones_web set activo = false
where activo and (upper(coalesce(codigo, '')) in ('DEMOCAFE10', 'DEMOBATIDO15') or titulo = 'Especial de prueba');

notify pgrst, 'reload schema';
commit;
