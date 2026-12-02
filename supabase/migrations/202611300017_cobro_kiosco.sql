alter table public.ventas add column pedido_kiosco_id uuid unique references public.pedidos(id);
alter table public.pedidos add column pagado_en timestamptz, add column metodo_pago_kiosco text;

create function public.cobrar_pedido_kiosco(p_pedido uuid, p_metodo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pedido public.pedidos%rowtype; venta uuid;
begin
  if coalesce(public.web_rol(),'') not in ('admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  if coalesce(p_metodo,'') not in ('efectivo','qr','tarjeta','transferencia') then raise exception 'Método inválido'; end if;
  select * into pedido from public.pedidos where id=p_pedido and origen='kiosco' for update;
  if not found or pedido.estado='cancelado' then raise exception 'Pedido no disponible'; end if;
  select id into venta from public.ventas where pedido_kiosco_id=p_pedido;
  if found then return venta; end if;
  perform pg_advisory_xact_lock(7084, hashtext(auth.uid()::text));
  if not exists(select 1 from public.turnos_caja_web where vendedor_id=auth.uid() and cierra_en is null) then
    raise exception 'Abre un turno de caja para cobrar el pedido';
  end if;
  insert into public.ventas(vendedor_id,total,metodo_pago,estado,fecha,pedido_kiosco_id)
  values(auth.uid(),pedido.total,p_metodo,'completada',now(),p_pedido) returning id into venta;
  insert into public.venta_items_web(venta_id,producto_id,nombre,cantidad,precio_unitario,extras_web)
  select venta, producto_id::uuid,nombre,cantidad,precio_unitario,extras_web
  from public.pedido_items_web where pedido_id::text=p_pedido::text;
  if not found then raise exception 'El pedido no tiene artículos'; end if;
  update public.pedidos set pagado_en=now(),metodo_pago_kiosco=p_metodo where id=p_pedido;
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
  values(auth.uid(),'cobro_kiosco','pedidos',p_pedido::text,jsonb_build_object('venta_id',venta,'total',pedido.total,'metodo_pago',p_metodo));
  return venta;
end $$;
revoke execute on function public.cobrar_pedido_kiosco(uuid,text) from public,anon;
grant execute on function public.cobrar_pedido_kiosco(uuid,text) to authenticated;

create function public.web_control_pago_kiosco() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.estado='preparando' and old.pagado_en is null then raise exception 'Cobra el pedido antes de preparar'; end if;
  if new.estado='cancelado' and old.pagado_en is not null then raise exception 'El pedido ya fue cobrado'; end if;
  return new;
end $$;
create trigger a_control_pago_kiosco before update of estado on public.pedidos
for each row when (old.origen='kiosco' and old.estado is distinct from new.estado)
execute function public.web_control_pago_kiosco();

create function public.web_turnos_retiro() returns table(codigo text, estado text)
language sql stable security definer set search_path = '' as $$
  select p.codigo,p.estado from public.pedidos p
  where p.origen='kiosco' and p.tipo_entrega='recoger' and p.pagado_en is not null
    and p.estado in ('preparando','listo') and p.created_at >= now() - interval '12 hours'
  order by p.created_at desc limit 60
$$;
revoke execute on function public.web_turnos_retiro() from public;
grant execute on function public.web_turnos_retiro() to anon,authenticated;
notify pgrst,'reload schema';
