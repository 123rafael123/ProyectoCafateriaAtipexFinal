create table public.ayuda_kiosco (
  id uuid primary key,
  creado_en timestamptz not null default now(),
  atendido_en timestamptz
);

alter table public.ayuda_kiosco enable row level security;
revoke all on public.ayuda_kiosco from public, anon, authenticated;
grant select, update (atendido_en) on public.ayuda_kiosco to authenticated;
create policy ayuda_kiosco_equipo_lectura on public.ayuda_kiosco for select to authenticated
  using (public.web_rol() in ('admin', 'vendedor'));
create policy ayuda_kiosco_equipo_atencion on public.ayuda_kiosco for update to authenticated
  using (public.web_rol() in ('admin', 'vendedor'))
  with check (public.web_rol() in ('admin', 'vendedor') and atendido_en is not null);

create function public.web_pedir_ayuda_kiosco(p_solicitud uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_solicitud is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(592171031);
  if exists (select 1 from public.ayuda_kiosco where id = p_solicitud) then return true; end if;
  if exists (select 1 from public.ayuda_kiosco where atendido_en is null and creado_en > now() - interval '30 seconds') then
    return false;
  end if;
  insert into public.ayuda_kiosco (id) values (p_solicitud);
  return true;
end;
$$;

revoke all on function public.web_pedir_ayuda_kiosco(uuid) from public;
grant execute on function public.web_pedir_ayuda_kiosco(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
