create table public.combos_web (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 80),
  producto_1 uuid not null references public.productos(id) on delete cascade,
  producto_2 uuid not null references public.productos(id) on delete cascade,
  prioridad integer not null default 0,
  activo boolean not null default true,
  check (producto_1 <> producto_2)
);

alter table public.combos_web enable row level security;
grant select on public.combos_web to anon, authenticated;
grant insert, update, delete on public.combos_web to authenticated;
create policy combos_publicos on public.combos_web for select to anon, authenticated using (activo);
create policy combos_admin on public.combos_web for all to authenticated
  using (public.web_rol() = 'admin') with check (public.web_rol() = 'admin');

insert into public.combos_web (titulo, producto_1, producto_2, prioridad)
select combo.titulo, first_item.id, second_item.id, combo.prioridad
from (values
  ('Pausa dulce', 'Capuchino', 'Brownie', 30),
  ('Almuerzo fresco', 'Emparedado de pollo al pesto', 'Batido de frutilla', 20),
  ('Tarde italiana', 'Espresso', 'Tiramisú en vaso', 10)
) as combo(titulo, primero, segundo, prioridad)
cross join lateral (select id from public.productos where nombre = combo.primero and activo order by id limit 1) first_item
cross join lateral (select id from public.productos where nombre = combo.segundo and activo order by id limit 1) second_item;

notify pgrst, 'reload schema';
