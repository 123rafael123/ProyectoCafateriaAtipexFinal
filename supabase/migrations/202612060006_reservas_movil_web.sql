begin;

do $migration$
begin
  if to_regprocedure('public.mobile_create_reserva(smallint,timestamptz,timestamptz,smallint,text)') is null then
    return;
  end if;

  execute $definition$
    create or replace function public.mobile_create_reserva(
      p_mesa_numero smallint, p_inicio timestamptz, p_fin timestamptz,
      p_personas smallint, p_notas text
    ) returns uuid
    language plpgsql security definer set search_path = '' as $body$
    declare
      capacidad_mesa smallint;
      reserva_id uuid;
    begin
      if public.web_rol() is distinct from 'comprador' then
        raise exception 'Solo un comprador puede reservar';
      end if;
      if p_inicio is null or p_fin is null or p_inicio <= now() or p_fin <= p_inicio then
        raise exception 'Horario de reserva inválido';
      end if;
      if p_personas is null or p_personas not between 1 and 99 then
        raise exception 'Cantidad de personas inválida';
      end if;

      -- Usa el mismo bloqueo que web_reserva_mesas para coordinar ambos canales.
      perform pg_advisory_xact_lock(61890711);
      select capacidad into capacidad_mesa from public.mesas_web
      where numero = p_mesa_numero and activa for share;
      if not found or p_personas > capacidad_mesa then
        raise exception 'Mesa no disponible para esa cantidad';
      end if;
      if exists (
        select 1 from public.reservas_mesas_web r
        where r.mesas @> array[p_mesa_numero]::smallint[]
          and r.liberada is null and r.estado is distinct from 'cancelada'
          and ((r.inicio < p_fin and p_inicio < r.fin) or (r.ocupada and r.fin <= now()))
      ) then
        raise exception 'La mesa ya está reservada en ese horario';
      end if;

      insert into public.reservas_mesas_web (
        mesas, inicio, fin, ocupada, cliente_id, personas, notas, estado
      ) values (
        array[p_mesa_numero]::smallint[], p_inicio, p_fin, false,
        auth.uid(), p_personas, nullif(trim(p_notas), ''), 'pendiente'
      ) returning id into reserva_id;
      return reserva_id;
    end;
    $body$
  $definition$;
end;
$migration$;

commit;
