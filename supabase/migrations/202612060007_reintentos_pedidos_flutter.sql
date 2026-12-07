begin;

create function public.mobile_create_order_once(
  p_tipo_entrega text, p_direccion text, p_latitud double precision,
  p_longitud double precision, p_items jsonb, p_solicitud uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pedido_id uuid;
  cliente_id_actual uuid;
begin
  if public.web_rol() is distinct from 'comprador' then
    raise exception 'Solo un comprador puede crear pedidos';
  end if;
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;

  perform pg_advisory_xact_lock(71890713, hashtext(p_solicitud::text));
  select p.id,p.cliente_id into pedido_id,cliente_id_actual
  from public.pedidos p where p.solicitud_cliente = p_solicitud;
  if found then
    if cliente_id_actual is distinct from actor then raise exception 'Solicitud inválida'; end if;
    return pedido_id;
  end if;

  pedido_id := public.mobile_create_order_with_options(
    p_tipo_entrega,p_direccion,p_latitud,p_longitud,p_items
  );
  update public.pedidos set solicitud_cliente = p_solicitud
  where id = pedido_id and cliente_id = actor;
  if not found then raise exception 'No se pudo confirmar el pedido'; end if;
  return pedido_id;
end;
$$;

revoke execute on function public.mobile_create_order_once(text,text,double precision,double precision,jsonb,uuid) from public,anon;
grant execute on function public.mobile_create_order_once(text,text,double precision,double precision,jsonb,uuid) to authenticated;
notify pgrst,'reload schema';

commit;
