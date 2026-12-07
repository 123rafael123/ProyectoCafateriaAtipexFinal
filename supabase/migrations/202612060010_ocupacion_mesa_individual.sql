begin;
alter table public.mesas_web add column ocupada_desde timestamptz;

create function public.web_ocupar_mesa(p_mesa smallint, p_ocupada boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  anterior timestamptz;
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor','mesero') then
    raise exception 'Acceso no autorizado';
  end if;
  if p_ocupada is null then raise exception 'Acción inválida'; end if;
  perform pg_advisory_xact_lock(61890711);
  select ocupada_desde into anterior from public.mesas_web where activa and numero=p_mesa for update;
  if not found then raise exception 'Mesa no disponible'; end if;
  if p_ocupada = (anterior is not null) then return; end if;
  if p_ocupada and exists (
    select 1 from public.reservas_mesas_web r where p_mesa = any(r.mesas) and r.liberada is null
      and (to_jsonb(r)->>'estado') is distinct from 'cancelada'
      and (r.ocupada or (r.inicio <= clock_timestamp() and r.fin > clock_timestamp()))
  ) then raise exception 'Esta mesa tiene una reserva activa. Gestiona la reserva desde el salón web.'; end if;
  update public.mesas_web set ocupada_desde = case when p_ocupada then clock_timestamp() end where numero=p_mesa;
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
  values(auth.uid(),case when p_ocupada then 'ocupar_mesa' else 'liberar_mesa' end,'mesas_web',p_mesa::text,
         jsonb_build_object('antes', anterior is not null, 'despues', p_ocupada));
end $$;
revoke execute on function public.web_ocupar_mesa(smallint,boolean) from public, anon;
grant execute on function public.web_ocupar_mesa(smallint,boolean) to authenticated;

create or replace function public.web_mesas_kiosco()
returns table (numero smallint, capacidad smallint, estado text, hasta timestamptz, proxima_reserva timestamptz)
language sql volatile security definer set search_path = '' as $$
  with momento as materialized (select clock_timestamp() as ahora)
  select m.numero, m.capacidad,
    case when m.ocupada_desde is not null or coalesce(r.ocupada, false) or p.activo then 'ocupada'
         when r.fin is not null then 'reservada' else 'libre' end,
    case when m.ocupada_desde is null and not coalesce(r.ocupada, false) and not p.activo then r.fin end,
    r.proxima
  from public.mesas_web m cross join momento t
  cross join lateral (
    select bool_or(r.ocupada) as ocupada,
      max(r.fin) filter (where r.inicio <= t.ahora and r.fin > t.ahora) as fin,
      min(r.inicio) filter (where r.inicio > t.ahora) as proxima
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

create function public.web_nombre_repartidor_pedido(p_pedido uuid)
returns text language sql stable security definer set search_path = '' as $$
  select nullif(r.nombre,'') from public.pedidos p join public.perfiles_web r on r.user_id=p.repartidor_id
  where p.id=p_pedido and p.tipo_entrega='delivery' and public.web_rol() in ('admin','vendedor')
$$;
revoke execute on function public.web_nombre_repartidor_pedido(uuid) from public, anon;
grant execute on function public.web_nombre_repartidor_pedido(uuid) to authenticated;

create function public.mobile_cupon_vigente(p_codigo text)
returns numeric language sql stable security definer set search_path = '' as $$
  select descuento from public.promociones_web
  where public.web_rol()='comprador' and activo and nullif(trim(p_codigo),'') is not null
    and upper(trim(codigo))=upper(trim(p_codigo)) and descuento > 0 and descuento <= 100
    and empieza_en <= now() and (termina_en is null or now() < termina_en)
  order by empieza_en desc, id limit 1
$$;

create function public.mobile_crear_pedido_con_cupon(
  p_tipo_entrega text, p_direccion text, p_latitud double precision, p_longitud double precision,
  p_items jsonb, p_solicitud uuid, p_codigo text, p_descuento numeric
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  pedido uuid;
  cliente uuid;
  porcentaje numeric;
begin
  if public.web_rol() is distinct from 'comprador' then raise exception 'Solo un comprador puede crear pedidos'; end if;
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(71890713, hashtext(p_solicitud::text));
  select id, cliente_id into pedido, cliente from public.pedidos where solicitud_cliente=p_solicitud;
  if found then
    if cliente is distinct from auth.uid() then raise exception 'Solicitud inválida'; end if;
    return pedido;
  end if;
  porcentaje := public.mobile_cupon_vigente(p_codigo);
  if porcentaje is null or porcentaje is distinct from p_descuento then
    raise exception 'El cupón cambió o venció. Vuelve a validarlo.';
  end if;
  pedido := public.mobile_create_order_once(p_tipo_entrega,p_direccion,p_latitud,p_longitud,p_items,p_solicitud);
  update public.pedido_items_web set precio_unitario=round(precio_unitario*(100-porcentaje)/100,2)
  where pedido_id::text=pedido::text;
  update public.pedidos set total=(
    select coalesce(sum(subtotal),0) from public.pedido_items_web where pedido_id::text=pedido::text
  ) where id=pedido;
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
  values(auth.uid(),'cupon_aplicado','pedidos',pedido::text,jsonb_build_object('codigo',upper(trim(p_codigo)),'descuento',porcentaje));
  return pedido;
end $$;
revoke execute on function public.mobile_cupon_vigente(text),
  public.mobile_crear_pedido_con_cupon(text,text,double precision,double precision,jsonb,uuid,text,numeric) from public, anon;
grant execute on function public.mobile_cupon_vigente(text),
  public.mobile_crear_pedido_con_cupon(text,text,double precision,double precision,jsonb,uuid,text,numeric) to authenticated;

notify pgrst,'reload schema';
commit;
