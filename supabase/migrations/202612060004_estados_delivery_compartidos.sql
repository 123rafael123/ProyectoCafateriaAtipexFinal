begin;

do $migration$
begin
  if to_regprocedure('public.demo_pedido_estado()') is null then return; end if;

  execute $definition$
    create or replace function public.demo_pedido_estado()
    returns trigger language plpgsql set search_path = '' as $body$
    declare
      item record;
    begin
      if old.estado is not distinct from new.estado then return new; end if;

      if not (
        (old.estado, new.estado) in (('recibido','preparando'),('recibido','cancelado'),('preparando','listo'))
        or (old.tipo_entrega is distinct from 'delivery' and old.estado = 'listo' and new.estado = 'entregado')
        or (old.tipo_entrega = 'delivery' and old.repartidor_id is not null
            and (old.estado, new.estado) in (('listo','en_camino'),('en_camino','entregado')))
      ) then
        raise exception 'Cambio de estado no permitido';
      end if;

      if new.estado = 'preparando' then
        for item in
          select producto_id, sum(cantidad) as unidades
          from public.pedido_items_web where pedido_id::text = old.id::text
          group by producto_id order by producto_id
        loop
          update public.productos set stock = stock - item.unidades
          where id::text = item.producto_id::text and stock >= item.unidades;
          if not found then raise exception 'Stock insuficiente'; end if;
        end loop;
      end if;

      insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
      values(auth.uid(),'cambio_estado','pedidos',old.id::text,
             jsonb_build_object('antes',old.estado,'despues',new.estado));
      return new;
    end
    $body$
  $definition$;
end;
$migration$;

commit;
