create function public.crear_pedido_kiosco(p_tipo_entrega text, p_mesa integer, p_items jsonb, p_solicitud uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  comprobante jsonb;
  pedido uuid;
begin
  if p_solicitud is null then raise exception 'Solicitud inválida'; end if;
  if p_tipo_entrega is null or p_tipo_entrega not in ('mesa','recoger') then raise exception 'Elige un tipo de entrega'; end if;
  if p_mesa is not null and (p_tipo_entrega <> 'mesa' or p_mesa not between 1 and 999) then
    raise exception 'Número de mesa inválido';
  end if;
  perform pg_advisory_xact_lock(61890712,hashtext(p_solicitud::text));
  select id into pedido from public.pedidos where solicitud_kiosco=p_solicitud;
  if pedido is null then
    comprobante := public.crear_pedido_web_seguible('Cliente kiosco','00000000',p_tipo_entrega,
      case when p_mesa is not null then 'Mesa indicada: ' || p_mesa end,p_items);
    update public.pedidos p set origen='kiosco', solicitud_kiosco=p_solicitud, cliente_telefono=null
    from public.seguimiento_web s
    where s.token=(comprobante->>'token')::uuid and s.pedido_id::text=p.id::text
    returning p.id into pedido;
    if pedido is null then raise exception 'No se pudo registrar el pedido del kiosco'; end if;
  end if;
  return (select jsonb_build_object('code',codigo,'total',total) from public.pedidos where id=pedido);
end $$;
alter table public.pedidos add column solicitud_kiosco uuid unique;
revoke execute on function public.crear_pedido_kiosco(text,integer,jsonb,uuid) from public;
grant execute on function public.crear_pedido_kiosco(text,integer,jsonb,uuid) to anon,authenticated;

create or replace trigger ingredientes_al_preparar after update of estado on public.pedidos
for each row when (old.origen in ('web','kiosco') and old.estado = 'recibido' and new.estado = 'preparando')
execute function public.web_ingredientes_pedido();

-- La instalación inicial distingue pedidos web. Los despliegues con un disparador general ya descuentan el producto.
do $$
begin
  if exists (select 1 from pg_trigger where tgrelid='public.pedidos'::regclass and tgname='pedidos_web_descontar_stock') then
    execute $trigger$create or replace trigger pedidos_web_descontar_stock
      before update of estado on public.pedidos
      for each row when (old.origen in ('web','kiosco') and old.estado is not null and new.estado is distinct from old.estado)
      execute function public.web_descontar_stock_al_preparar()$trigger$;
  end if;
end $$;
notify pgrst,'reload schema';
