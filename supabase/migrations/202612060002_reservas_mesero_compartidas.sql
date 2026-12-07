begin;

create function public.web_reservas_activas_mesero()
returns table (mesas smallint[], inicio timestamptz, fin timestamptz, ocupada boolean)
language sql stable security definer set search_path = '' as $$
  select r.mesas, r.inicio, r.fin, r.ocupada
  from public.reservas_mesas_web r
  where public.web_rol() = 'mesero' and r.liberada is null
    and (r.ocupada or (r.inicio <= now() and r.fin > now()))
  order by r.inicio;
$$;

revoke execute on function public.web_reservas_activas_mesero() from public, anon;
grant execute on function public.web_reservas_activas_mesero() to authenticated;
notify pgrst, 'reload schema';

commit;
