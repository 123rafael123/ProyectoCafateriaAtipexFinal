begin;

alter table public.pedidos
  add column cliente_id uuid references auth.users(id) on delete set null,
  add column solicitud_cliente uuid unique;

create index pedidos_cliente_historial_idx on public.pedidos(cliente_id, created_at desc)
  where cliente_id is not null;

create function public.mobile_crear_perfil(p_nombre text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if char_length(btrim(coalesce(p_nombre, ''))) not between 2 and 80 then
    raise exception 'Ingresa un nombre válido';
  end if;
  insert into public.perfiles_web(user_id, nombre, rol)
  values(auth.uid(), btrim(p_nombre), 'comprador')
  on conflict (user_id) do nothing;
end $$;

create function public.mobile_crear_pedido(
  p_telefono text, p_entrega text, p_direccion text, p_notas text, p_items jsonb, p_solicitud uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  nombre_cliente text;
  pedido public.pedidos%rowtype;
  comprobante jsonb;
begin
  if public.web_rol() is distinct from 'comprador' then raise exception 'Acceso no autorizado'; end if;
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(71890713, hashtext(p_solicitud::text));
  select * into pedido from public.pedidos where solicitud_cliente = p_solicitud;
  if found then
    if pedido.cliente_id is distinct from actor then raise exception 'Solicitud inválida'; end if;
    return jsonb_build_object('code', pedido.codigo, 'total', pedido.total);
  end if;

  if p_entrega is null or p_entrega not in ('recoger', 'delivery') then raise exception 'Entrega inválida'; end if;
  if p_entrega = 'delivery' and char_length(btrim(coalesce(p_direccion, ''))) not between 8 and 250 then
    raise exception 'Ingresa una dirección de entrega válida';
  end if;
  if char_length(regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g')) not between 6 and 15
     or char_length(p_telefono) > 24 then raise exception 'Ingresa un teléfono válido'; end if;
  if char_length(coalesce(p_notas, '')) > 250 then raise exception 'Las notas admiten hasta 250 caracteres'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Ingresa entre 1 y 50 líneas de pedido';
  end if;

  select nombre into nombre_cliente from public.perfiles_web where user_id = actor and activo and rol = 'comprador' for share;
  if not found then raise exception 'Acceso no autorizado'; end if;

  comprobante := public.crear_pedido_web_seguible(nombre_cliente, p_telefono, 'recoger', p_notas, p_items);
  update public.pedidos p
  set cliente_id = actor, solicitud_cliente = p_solicitud, tipo_entrega = p_entrega,
      direccion_entrega = case when p_entrega = 'delivery' then btrim(p_direccion) end
  from public.seguimiento_web s where s.token = (comprobante->>'token')::uuid and s.pedido_id = p.id::text
  returning p.* into pedido;
  if not found then raise exception 'No se pudo registrar el pedido'; end if;
  return jsonb_build_object('code', pedido.codigo, 'total', pedido.total);
end $$;

create function public.mobile_mis_pedidos()
returns table (
  id uuid, codigo text, tipo_entrega text, direccion_entrega text, estado text,
  total numeric, created_at timestamptz, items jsonb
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.codigo, p.tipo_entrega, p.direccion_entrega, p.estado, p.total, p.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('nombre', i.nombre, 'cantidad', i.cantidad, 'extras_web', i.extras_web)
      order by i.id) from public.pedido_items_web i where i.pedido_id = p.id::text), '[]'::jsonb)
  from public.pedidos p
  where p.cliente_id = auth.uid() and public.web_rol() = 'comprador'
  order by p.created_at desc, p.id limit 50
$$;

revoke execute on function public.mobile_crear_perfil(text),
  public.mobile_crear_pedido(text,text,text,text,jsonb,uuid), public.mobile_mis_pedidos() from public, anon;
grant execute on function public.mobile_crear_perfil(text),
  public.mobile_crear_pedido(text,text,text,text,jsonb,uuid), public.mobile_mis_pedidos() to authenticated;

notify pgrst, 'reload schema';
commit;
