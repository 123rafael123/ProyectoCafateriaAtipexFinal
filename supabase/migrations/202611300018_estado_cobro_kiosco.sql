create function public.consultar_cobro_kiosco(p_solicitud uuid)
returns table(pagado boolean, cancelado boolean)
language sql stable security definer set search_path = '' as $$
  select p.pagado_en is not null, p.estado = 'cancelado'
  from public.pedidos p
  where p.origen = 'kiosco' and p.solicitud_kiosco = p_solicitud
    and p.created_at >= now() - interval '1 hour'
$$;
revoke execute on function public.consultar_cobro_kiosco(uuid) from public;
grant execute on function public.consultar_cobro_kiosco(uuid) to anon, authenticated;
notify pgrst,'reload schema';
