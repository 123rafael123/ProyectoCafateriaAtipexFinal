begin;

create table public.cuentas_mesa_web (
  id uuid primary key default gen_random_uuid(),
  mesas smallint[] not null check (cardinality(mesas)>0),
  reserva_id uuid references public.reservas_mesas_web(id),
  abierta_en timestamptz not null default clock_timestamp(),
  cerrada_en timestamptz,
  cerrada_por uuid references auth.users(id)
);
alter table public.cuentas_mesa_web enable row level security;
alter table public.pedidos add column cuenta_mesa_id uuid references public.cuentas_mesa_web(id);
create index pedidos_cuenta_mesa_idx on public.pedidos(cuenta_mesa_id) where cuenta_mesa_id is not null;

create function public.web_adjuntar_cuenta_mesa() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  cuenta public.cuentas_mesa_web%rowtype;
  reserva public.reservas_mesas_web%rowtype;
  numeros smallint[];
begin
  if tg_op='UPDATE' then
    if old.cuenta_mesa_id is not null and new.mesa_numero is distinct from old.mesa_numero
        and exists (select 1 from public.cuentas_mesa_web where id=old.cuenta_mesa_id and cerrada_en is not null) then
      raise exception 'La cuenta de ese pedido ya está cerrada';
    end if;
    if new.mesa_numero is not distinct from old.mesa_numero and old.cuenta_mesa_id is not null then
      return new;
    end if;
  end if;

  if new.tipo_entrega is distinct from 'mesa' or new.mesa_numero is null or new.estado not in ('recibido','preparando','listo') then
    new.cuenta_mesa_id := null;
    return new;
  end if;
  perform pg_advisory_xact_lock(61890711);
  select * into cuenta from public.cuentas_mesa_web where cerrada_en is null and new.mesa_numero=any(mesas) for update;
  if not found then
    select * into reserva from public.reservas_mesas_web
    where new.mesa_numero=any(mesas) and liberada is null and ocupada
    order by inicio desc limit 1;
    numeros := coalesce(reserva.mesas, array[new.mesa_numero]);
    if exists (select 1 from public.cuentas_mesa_web where cerrada_en is null and mesas && numeros) then
      raise exception 'Otra mesa del grupo tiene una cuenta abierta. Cierra esa cuenta antes de unirlas.';
    end if;
    insert into public.cuentas_mesa_web(mesas,reserva_id) values(numeros,reserva.id) returning * into cuenta;
  end if;
  new.cuenta_mesa_id := cuenta.id;
  return new;
end $$;
create trigger pedidos_adjuntar_cuenta_mesa before insert or update of mesa_numero on public.pedidos
for each row execute function public.web_adjuntar_cuenta_mesa();
revoke execute on function public.web_adjuntar_cuenta_mesa() from public,anon,authenticated;

create function public.web_cerrar_cuenta_cancelada() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.cuentas_mesa_web where id=new.cuenta_mesa_id for update;
  if not exists (select 1 from public.pedidos
      where cuenta_mesa_id=new.cuenta_mesa_id and estado<>'cancelado') then
    update public.cuentas_mesa_web set cerrada_en=clock_timestamp(),cerrada_por=auth.uid()
      where id=new.cuenta_mesa_id and cerrada_en is null;
  end if;
  return new;
end $$;
create trigger pedidos_cerrar_cuenta_cancelada after update of estado on public.pedidos
for each row when (old.estado is distinct from new.estado and new.estado='cancelado' and new.cuenta_mesa_id is not null)
execute function public.web_cerrar_cuenta_cancelada();
revoke execute on function public.web_cerrar_cuenta_cancelada() from public,anon,authenticated;

-- Keep existing active rounds attached during the rollout.
update public.pedidos set mesa_numero=mesa_numero
where tipo_entrega='mesa' and mesa_numero is not null and estado in ('recibido','preparando','listo');

create function public.web_cuentas_mesa_abiertas() returns setof public.cuentas_mesa_web
language sql stable security definer set search_path='' as $$
  select c.* from public.cuentas_mesa_web c
  where c.cerrada_en is null and public.web_rol() in ('admin','vendedor','mesero') order by c.abierta_en
$$;

create function public.web_historial_cuentas_mesa() returns setof public.cuentas_mesa_web
language sql stable security definer set search_path='' as $$
  select c.* from public.cuentas_mesa_web c
  where c.cerrada_en is not null and public.web_rol() in ('admin','vendedor')
  order by c.cerrada_en desc,c.id limit 25
$$;
revoke execute on function public.web_historial_cuentas_mesa() from public,anon;
grant execute on function public.web_historial_cuentas_mesa() to authenticated;

create function public.web_cerrar_cuenta_mesa(p_cuenta uuid) returns void
language plpgsql security definer set search_path='' as $$
declare cuenta public.cuentas_mesa_web%rowtype;
begin
  if coalesce(public.web_rol(),'') not in ('admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  perform pg_advisory_xact_lock(61890711);
  select * into cuenta from public.cuentas_mesa_web where id=p_cuenta for update;
  if not found then raise exception 'La cuenta no existe'; end if;
  if cuenta.cerrada_en is not null then return; end if;
  if exists (select 1 from public.pedidos where cuenta_mesa_id=p_cuenta and estado<>'cancelado'
    and (estado<>'entregado' or pagado_en is null)) then
    raise exception 'Entrega todos los pedidos y registra sus cobros antes de cerrar la cuenta';
  end if;
  update public.cuentas_mesa_web set cerrada_en=clock_timestamp(),cerrada_por=auth.uid() where id=p_cuenta;
  update public.mesas_web set ocupada_desde=null where numero=any(cuenta.mesas);
  update public.reservas_mesas_web set liberada=clock_timestamp(),ocupada=false
    where id=cuenta.reserva_id and liberada is null;
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
    values(auth.uid(),'cuenta_mesa_cerrada','mesas_web',p_cuenta::text,jsonb_build_object('mesas',cuenta.mesas));
end $$;

revoke execute on function public.web_cuentas_mesa_abiertas(),public.web_cerrar_cuenta_mesa(uuid) from public,anon;
grant execute on function public.web_cuentas_mesa_abiertas(),public.web_cerrar_cuenta_mesa(uuid) to authenticated;

create or replace function public.web_mesas_kiosco()
returns table (numero smallint, capacidad smallint, estado text, hasta timestamptz, proxima_reserva timestamptz)
language sql volatile security definer set search_path = '' as $$
  with momento as materialized (select clock_timestamp() as ahora)
  select m.numero, m.capacidad,
    case when m.ocupada_desde is not null or coalesce(r.ocupada, false) or p.activo or cuenta.abierta then 'ocupada'
         when r.fin is not null then 'reservada' else 'libre' end,
    case when m.ocupada_desde is null and not coalesce(r.ocupada, false) and not p.activo and not cuenta.abierta then r.fin end,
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
  cross join lateral (select exists (select 1 from public.cuentas_mesa_web c
    where c.cerrada_en is null and m.numero=any(c.mesas)) as abierta) cuenta
  where m.activa
  order by m.numero
$$;

create or replace function public.web_crear_pedido_mesero(
  p_mesa smallint, p_notas text, p_items jsonb, p_solicitud uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pedido public.pedidos%rowtype;
  comprobante jsonb;
begin
  if coalesce(public.web_rol(),'') not in ('mesero','admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(71890712, hashtext(p_solicitud::text));
  select * into pedido from public.pedidos where solicitud_mesero = p_solicitud;
  if found then
    if pedido.mesero_id is distinct from actor then raise exception 'Solicitud inválida'; end if;
    return jsonb_build_object('code', pedido.codigo, 'total', pedido.total);
  end if;

  perform pg_advisory_xact_lock(61890711);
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


create or replace function public.web_asignar_mesa(p_pedido text, p_mesa smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then
    raise exception 'Acceso no autorizado';
  end if;
  perform pg_advisory_xact_lock(61890711);
  perform 1 from public.mesas_web where numero = p_mesa and activa for share;
  if not found then raise exception 'La mesa no está disponible'; end if;
  update public.pedidos set mesa_numero = p_mesa
  where id::text = p_pedido and tipo_entrega = 'mesa' and estado in ('recibido','preparando','listo');
  if not found then raise exception 'El pedido ya no está activo'; end if;
end $$;
revoke execute on function public.web_asignar_mesa(text,smallint) from public, anon;
grant execute on function public.web_asignar_mesa(text,smallint) to authenticated;

create function public.web_cupon_kiosco(p_codigo text) returns numeric
language sql stable security definer set search_path='' as $$
  select descuento from public.promociones_web
  where activo and empieza_en<=now() and (termina_en is null or now()<termina_en)
    and descuento>0 and descuento<=100 and nullif(trim(p_codigo),'') is not null
    and upper(trim(codigo))=upper(trim(p_codigo))
  order by empieza_en desc,id limit 1
$$;

create function public.web_crear_kiosco_con_cupon(
  p_tipo_entrega text,p_mesa integer,p_items jsonb,p_solicitud uuid,p_codigo text,p_descuento numeric
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  pedido uuid;
  porcentaje numeric;
  comprobante jsonb;
begin
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(61890712,hashtext(p_solicitud::text));
  select id into pedido from public.pedidos where solicitud_kiosco=p_solicitud;
  if found then
    return (select jsonb_build_object('code',codigo,'total',total) from public.pedidos where id=pedido);
  end if;
  porcentaje := public.web_cupon_kiosco(p_codigo);
  if porcentaje is null or porcentaje is distinct from p_descuento then
    raise exception 'El cupón cambió o venció. Quita el cupón o vuelve a validarlo.';
  end if;
  comprobante := public.crear_pedido_kiosco(p_tipo_entrega,p_mesa,p_items,p_solicitud);
  select id into strict pedido from public.pedidos where solicitud_kiosco=p_solicitud;
  update public.pedido_items_web set precio_unitario=round(precio_unitario*(100-porcentaje)/100,2)
  where pedido_id::text=pedido::text;
  update public.pedidos set total=(
    select coalesce(sum(subtotal),0) from public.pedido_items_web where pedido_id::text=pedido::text
  ) where id=pedido returning jsonb_build_object('code',codigo,'total',total) into comprobante;
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
  values(auth.uid(),'cupon_aplicado','pedidos',pedido::text,jsonb_build_object('codigo',upper(trim(p_codigo)),'descuento',porcentaje));
  return comprobante;
end $$;
revoke execute on function public.web_cupon_kiosco(text),public.web_crear_kiosco_con_cupon(text,integer,jsonb,uuid,text,numeric) from public;
grant execute on function public.web_cupon_kiosco(text),public.web_crear_kiosco_con_cupon(text,integer,jsonb,uuid,text,numeric) to anon,authenticated;

create function public.web_movimientos_mi_caja() returns table (
  id uuid, fecha timestamptz, total numeric, metodo_pago text, estado text, codigo text
)
language sql stable security invoker set search_path='' as $$
  select v.id,v.fecha,v.total,v.metodo_pago,v.estado,p.codigo
  from public.ventas v
  join public.turnos_caja_web t on t.id=v.turno_id and t.cierra_en is null
  left join public.pedidos p on p.id=v.pedido_id
  where v.vendedor_id=auth.uid() and public.web_rol() in ('admin','vendedor')
  order by v.fecha desc,v.id limit 50
$$;
revoke execute on function public.web_movimientos_mi_caja() from public,anon;
grant execute on function public.web_movimientos_mi_caja() to authenticated;

insert into public.promociones_web(titulo,descripcion,codigo,descuento,activo)
select p.titulo,p.descripcion,p.codigo,p.descuento,false
from (values
 ('Pausa Atipax', 'Ejemplo de descuento para probar con un café y un postre.', 'DEMOCAFE10', 10),
 ('Tarde de batidos', 'Ejemplo de cupón para probar con un batido.', 'DEMOBATIDO15', 15),
 ('Una pausa dulce', 'Ejemplo de promoción visual sin cupón.', null, null)
) p(titulo,descripcion,codigo,descuento)
where not exists (select 1 from public.promociones_web original where original.titulo=p.titulo
  and original.codigo is not distinct from p.codigo);

notify pgrst,'reload schema';
commit;
