create or replace function public.registrar_cambio_operativo_web()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  anterior jsonb := to_jsonb(old);
  actual jsonb := to_jsonb(new);
  campo text := tg_argv[0];
begin
  if (anterior -> campo) is distinct from (actual -> campo) then
    insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
    values (auth.uid(), 'cambio_' || campo, tg_table_name, coalesce(actual->>'id', actual->>'user_id', actual->>'numero'),
      jsonb_build_object('antes', anterior -> campo, 'despues', actual -> campo));
  end if;
  return new;
end $$;

create table if not exists public.mesas_web (
  numero smallint primary key check (numero between 1 and 999),
  capacidad smallint not null check (capacidad between 1 and 99),
  activa boolean not null default true
);
alter table public.mesas_web enable row level security;
grant select, insert, update on public.mesas_web to authenticated;
create policy mesas_equipo on public.mesas_web for select to authenticated
using (public.web_rol() in ('admin', 'vendedor'));
create policy mesas_admin on public.mesas_web for all to authenticated
using (public.web_rol() = 'admin') with check (public.web_rol() = 'admin');

alter table public.pedidos add column if not exists mesa_numero smallint references public.mesas_web(numero);
create index if not exists pedidos_mesa_activa_idx on public.pedidos(mesa_numero)
where estado in ('recibido','preparando','listo');

create or replace function public.web_asignar_mesa(p_pedido text, p_mesa smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then
    raise exception 'Acceso no autorizado';
  end if;
  perform 1 from public.mesas_web where numero = p_mesa and activa for share;
  if not found then raise exception 'La mesa no está disponible'; end if;
  update public.pedidos set mesa_numero = p_mesa
  where id::text = p_pedido and tipo_entrega = 'mesa' and estado in ('recibido','preparando','listo');
  if not found then raise exception 'El pedido ya no está activo'; end if;
end $$;
revoke execute on function public.web_asignar_mesa(text,smallint) from public, anon;
grant execute on function public.web_asignar_mesa(text,smallint) to authenticated;

create or replace trigger historial_mesa_web after update of mesa_numero on public.pedidos
for each row execute function public.registrar_cambio_operativo_web('mesa_numero');
create or replace trigger historial_extras_web after update of extras_web on public.productos
for each row execute function public.registrar_cambio_operativo_web('extras_web');
create or replace trigger historial_rol_web after update of rol on public.perfiles_web
for each row execute function public.registrar_cambio_operativo_web('rol');
create or replace trigger historial_acceso_web after update of activo on public.perfiles_web
for each row execute function public.registrar_cambio_operativo_web('activo');

create or replace function public.web_auditar_promocion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values (auth.uid(), lower(tg_op) || '_promocion', 'promociones_web', coalesce(new.id, old.id)::text,
    jsonb_build_object('antes', to_jsonb(old), 'despues', to_jsonb(new)));
  return null;
end $$;
revoke execute on function public.web_auditar_promocion() from public, anon, authenticated;
create or replace trigger historial_promociones_web after insert or update or delete on public.promociones_web
for each row execute function public.web_auditar_promocion();
notify pgrst, 'reload schema';
