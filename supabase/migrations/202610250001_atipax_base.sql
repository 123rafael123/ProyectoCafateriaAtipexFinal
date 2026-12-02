-- Esquema mínimo para instalar Atipax Web en un proyecto Supabase vacío.
create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  activo boolean not null default true
);

create table if not exists public.productos (
  id uuid primary key default gen_random_uuid(),
  categoria_id uuid references public.categorias(id) on delete set null,
  nombre text not null,
  descripcion text,
  precio numeric(12,2) not null check (precio >= 0),
  stock integer not null default 0 check (stock >= 0),
  stock_minimo integer not null default 0 check (stock_minimo >= 0),
  imagen_url text,
  destacado boolean not null default false,
  activo boolean not null default true
);
create index if not exists productos_categoria_idx on public.productos(categoria_id);

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid()
);

create table if not exists public.ventas (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid references auth.users(id) on delete set null
);

alter table public.categorias enable row level security;
alter table public.productos enable row level security;
alter table public.pedidos enable row level security;
alter table public.ventas enable row level security;

drop policy if exists categorias_tienda_lectura on public.categorias;
create policy categorias_tienda_lectura on public.categorias
  for select to anon, authenticated using (activo);
grant select on public.categorias to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pedidos'
    )
  then
    alter publication supabase_realtime add table public.pedidos;
  end if;
end $$;
