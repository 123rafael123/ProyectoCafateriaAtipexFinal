-- Catálogo ficticio para pruebas. Cargar solamente en la instancia de desarrollo.
insert into public.categorias (id, nombre) values
  ('2aec31da-7c22-418f-beb1-719aca6c7001', 'Cafés'),
  ('2aec31da-7c22-418f-beb1-719aca6c7002', 'Postres')
on conflict (nombre) do nothing;

insert into public.productos (id, categoria_id, nombre, descripcion, precio, stock, stock_minimo, destacado)
select p.id, c.id, p.nombre, p.descripcion, p.precio, p.stock, p.stock_minimo, p.destacado
from (values
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61001'::uuid, 'Cafés', 'Espresso', 'Café intenso de la casa.', 10.00, 30, 5, true),
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61002'::uuid, 'Cafés', 'Capuchino', 'Espresso con leche y espuma.', 16.00, 20, 5, true),
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61003'::uuid, 'Postres', 'Brownie', 'Brownie de chocolate.', 12.00, 12, 3, false)
) as p(id, categoria, nombre, descripcion, precio, stock, stock_minimo, destacado)
join public.categorias c on c.nombre = p.categoria
on conflict (id) do nothing;

-- Vincula las fotos a los tres productos de prueba sin sobrescribir fotos editadas.
update public.productos as p
set imagen_url = f.imagen_url
from (values
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61001'::uuid, '/assets/atipax-espresso.jpg'),
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61002'::uuid, '/assets/atipax-capuchino.jpg'),
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61003'::uuid, '/assets/atipax-brownie.jpg')
) as f(id, imagen_url)
where p.id = f.id and p.imagen_url is null;
