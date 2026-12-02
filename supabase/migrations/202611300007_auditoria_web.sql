-- Solo el servidor registra eventos. Las funciones y disparadores existentes
-- conservan sus permisos de propietario para insertar.
revoke insert, update, delete, truncate on public.auditoria_web from public, anon, authenticated;
grant insert on public.auditoria_web to service_role;
grant usage on sequence public.auditoria_web_id_seq to service_role;

create or replace function public.web_registrar_auditoria(
  p_accion text, p_entidad text, p_entidad_id text default null, p_detalle jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.web_rol(), '') not in ('admin', 'vendedor')
     or p_accion is distinct from 'inicio_sesion' or p_entidad is distinct from 'sesion' then
    raise exception 'Evento no autorizado';
  end if;
  insert into public.auditoria_web(actor_id,accion,entidad,detalle)
  values(auth.uid(),'inicio_sesion','sesion','{"canal":"web","origen":"cliente"}');
end $$;

create index if not exists auditoria_web_entidad_fecha on public.auditoria_web(entidad, creado_en desc, id desc);
create index if not exists auditoria_web_actor_fecha on public.auditoria_web(actor_id, creado_en desc, id desc);

create or replace trigger historial_visible_producto_web after update of activo on public.productos
for each row execute function public.registrar_cambio_operativo_web('activo');
create or replace trigger historial_capacidad_mesa_web after update of capacidad on public.mesas_web
for each row execute function public.registrar_cambio_operativo_web('capacidad');
create or replace trigger historial_activa_mesa_web after update of activa on public.mesas_web
for each row execute function public.registrar_cambio_operativo_web('activa');
create or replace trigger historial_opinion_visible_web after update of visible on public.opiniones_web
for each row execute function public.registrar_cambio_operativo_web('visible');
