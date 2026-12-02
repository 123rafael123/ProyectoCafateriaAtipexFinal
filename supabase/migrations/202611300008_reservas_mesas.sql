create table public.reservas_mesas_web (
  id uuid primary key default gen_random_uuid(),
  mesas smallint[] not null,
  inicio timestamptz not null,
  fin timestamptz not null check (fin > inicio),
  ocupada boolean not null default false,
  liberada timestamptz
);
alter table public.reservas_mesas_web enable row level security;
grant select on public.reservas_mesas_web to authenticated;
create policy reservas_equipo on public.reservas_mesas_web for select to authenticated
using (public.web_rol() in ('admin','vendedor'));

create function public.web_reserva_mesas(p_accion text, p_id uuid default null, p_mesas smallint[] default null,
  p_inicio timestamptz default null, p_fin timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  reserva public.reservas_mesas_web;
begin
  if coalesce(public.web_rol(),'') not in ('admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  perform pg_advisory_xact_lock(61890711);
  if p_accion = 'reservar' then
    if coalesce(cardinality(p_mesas),0) < 2 or p_inicio is null or p_fin is null
       or p_inicio >= p_fin or p_fin <= now() then raise exception 'Elige al menos dos mesas y un horario válido'; end if;
    if (select count(*) from public.mesas_web where activa and numero = any(p_mesas)) <> cardinality(p_mesas)
      then raise exception 'Hay mesas repetidas o no disponibles'; end if;
    if exists (select 1 from public.reservas_mesas_web r where r.liberada is null and r.mesas && p_mesas
        and ((r.inicio < p_fin and p_inicio < r.fin) or (r.ocupada and r.fin <= now())))
      then raise exception 'Una mesa ya tiene una reserva cruzada o sigue ocupada'; end if;
    insert into public.reservas_mesas_web(mesas,inicio,fin) values(p_mesas,p_inicio,p_fin) returning * into reserva;
  elsif p_accion = 'ocupar' then
    select * into reserva from public.reservas_mesas_web where id=p_id and liberada is null
      and not ocupada and inicio <= now() and fin > now();
    if not found then raise exception 'La reserva no está en horario'; end if;
    if exists (select 1 from public.reservas_mesas_web r where r.id<>p_id and r.liberada is null and r.ocupada
      and r.mesas && reserva.mesas) then raise exception 'Una mesa sigue ocupada'; end if;
    update public.reservas_mesas_web set ocupada=true where id=p_id returning * into reserva;
  elsif p_accion = 'liberar' then
    update public.reservas_mesas_web set liberada=now(), ocupada=false
    where id=p_id and liberada is null returning * into reserva;
    if not found then raise exception 'La reserva ya fue liberada'; end if;
  else
    raise exception 'Acción inválida';
  end if;
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
  values(auth.uid(),p_accion || '_union_mesas','mesas_web',reserva.id::text,to_jsonb(reserva));
end $$;
revoke execute on function public.web_reserva_mesas(text,uuid,smallint[],timestamptz,timestamptz) from public, anon;
grant execute on function public.web_reserva_mesas(text,uuid,smallint[],timestamptz,timestamptz) to authenticated;
notify pgrst,'reload schema';
