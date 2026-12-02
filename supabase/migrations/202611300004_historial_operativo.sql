create or replace function public.registrar_cambio_operativo_web()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  anterior jsonb := to_jsonb(old);
  actual jsonb := to_jsonb(new);
  campo text := tg_argv[0];
begin
  if (anterior -> campo) is distinct from (actual -> campo) then
    insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
    values (auth.uid(), 'cambio_' || campo, tg_table_name, actual->>'id',
      jsonb_build_object('antes', anterior -> campo, 'despues', actual -> campo));
  end if;
  return new;
end $$;
revoke execute on function public.registrar_cambio_operativo_web() from public, anon, authenticated;

create or replace trigger historial_stock_web after update of stock on public.productos
for each row execute function public.registrar_cambio_operativo_web('stock');
create or replace trigger historial_precio_web after update of precio on public.productos
for each row execute function public.registrar_cambio_operativo_web('precio');
create or replace trigger historial_estado_pedido_web after update of estado on public.pedidos
for each row execute function public.registrar_cambio_operativo_web('estado');
