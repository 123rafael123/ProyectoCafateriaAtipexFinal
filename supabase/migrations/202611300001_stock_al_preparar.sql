-- Los pedidos web se descuentan del inventario una sola vez, al empezar a prepararlos.
create or replace function public.web_descontar_stock_al_preparar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  tiene_detalle boolean := false;
begin
  if (old.estado = 'recibido' and new.estado = 'cancelado')
     or (old.estado = 'preparando' and new.estado = 'listo')
     or (old.estado = 'listo' and new.estado = 'entregado') then
    return new;
  end if;

  if old.estado <> 'recibido' or new.estado is distinct from 'preparando' then
    raise exception 'Cambio de estado no permitido para este pedido';
  end if;

  for item in
    select producto_id, min(nombre) as nombre, sum(cantidad) as cantidad
    from public.pedido_items_web
    where pedido_id = old.id::text
    group by producto_id
    order by producto_id
  loop
    tiene_detalle := true;
    update public.productos
    set stock = stock - item.cantidad
    where id::text = item.producto_id
      and activo
      and stock >= item.cantidad;

    if not found then
      raise exception 'Stock insuficiente o producto no disponible: %', item.nombre;
    end if;
  end loop;

  if not tiene_detalle then
    raise exception 'El pedido no tiene productos registrados';
  end if;
  return new;
end $$;

revoke execute on function public.web_descontar_stock_al_preparar() from public, anon, authenticated;

create or replace trigger pedidos_web_descontar_stock
before update of estado on public.pedidos
for each row
when (old.origen = 'web' and old.estado is not null and new.estado is distinct from old.estado)
execute function public.web_descontar_stock_al_preparar();
