-- Carta propuesta para revisión. Las altas quedan ocultas y sin existencias.
-- Los tres productos existentes solo reciben descripción y opciones; conservan precio, foto y stock.
insert into public.categorias(nombre)
values ('Cafés'), ('Bebidas frías'), ('Tés y chocolate'), ('Panadería y salados'), ('Postres')
on conflict (nombre) do nothing;

with carta(categoria,nombre,descripcion,precio,extras,imagen) as (values
  ('Cafés', 'Espresso', 'Café corto e intenso con crema natural.', 10, '[{"id":"azucar","nombre":"Azúcar extra","precio":1}]'::jsonb, '/assets/atipax-espresso.jpg'),
  ('Cafés', 'Americano', 'Espresso alargado con agua caliente.', 13, '[{"id":"shot","nombre":"Shot de espresso","precio":4}]'::jsonb, null::text),
  ('Cafés', 'Capuchino', 'Espresso, leche vaporizada y una capa de espuma.', 16, '[{"id":"azucar","nombre":"Azúcar extra","precio":1},{"id":"shot","nombre":"Shot de espresso","precio":4},{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5}]'::jsonb, '/assets/atipax-capuchino.jpg'),
  ('Cafés', 'Flat white', 'Doble espresso con leche de microespuma fina.', 20, '[{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5}]'::jsonb, null::text),
  ('Cafés', 'Moca', 'Espresso con chocolate y leche vaporizada.', 22, '[{"id":"shot","nombre":"Shot de espresso","precio":4},{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5}]'::jsonb, null::text),
  ('Bebidas frías', 'Cold brew', 'Café infusionado en frío, servido con hielo.', 21, '[{"id":"vainilla","nombre":"Jarabe de vainilla","precio":3}]'::jsonb, null::text),
  ('Bebidas frías', 'Latte helado', 'Espresso, leche fría y hielo.', 21, '[{"id":"shot","nombre":"Shot de espresso","precio":4},{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5},{"id":"vainilla","nombre":"Jarabe de vainilla","precio":3}]'::jsonb, null::text),
  ('Bebidas frías', 'Limonada de menta', 'Limón, menta y hielo.', 17, '[]'::jsonb, null::text),
  ('Tés y chocolate', 'Matcha latte', 'Té verde matcha batido con leche.', 24, '[{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5},{"id":"vainilla","nombre":"Jarabe de vainilla","precio":3}]'::jsonb, null::text),
  ('Tés y chocolate', 'Chai latte', 'Té negro con especias y leche.', 21, '[{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5}]'::jsonb, null::text),
  ('Tés y chocolate', 'Chocolate caliente', 'Bebida de chocolate con leche vaporizada.', 19, '[{"id":"avena","nombre":"Cambiar a bebida de avena","precio":5}]'::jsonb, null::text),
  ('Panadería y salados', 'Croissant de mantequilla', 'Masa laminada horneada, dorada y crujiente.', 15, '[]'::jsonb, null::text),
  ('Panadería y salados', 'Tostado de jamón y queso', 'Pan tostado con jamón y queso fundido.', 25, '[]'::jsonb, null::text),
  ('Panadería y salados', 'Focaccia caprese', 'Focaccia con tomate, mozzarella y albahaca.', 29, '[]'::jsonb, null::text),
  ('Postres', 'Brownie', 'Brownie de chocolate con centro húmedo.', 12, '[]'::jsonb, '/assets/atipax-brownie.jpg'),
  ('Postres', 'Cheesecake de frutos rojos', 'Tarta de queso con salsa de frutos rojos.', 25, '[]'::jsonb, null::text),
  ('Postres', 'Alfajor de dulce de leche', 'Dos galletas suaves rellenas de dulce de leche.', 11, '[]'::jsonb, null::text)
), demo(id,nombre) as (values
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61001'::uuid,'Espresso'),
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61002'::uuid,'Capuchino'),
  ('b29136ec-bbc4-46e8-a4a3-b79da0b61003'::uuid,'Brownie')
), actualizados as (
  update public.productos p set descripcion=m.descripcion, extras_web=m.extras
  from carta m join demo d on d.nombre=m.nombre where p.id=d.id
  returning p.id
)
insert into public.productos(categoria_id,nombre,descripcion,precio,stock,stock_minimo,imagen_url,activo,extras_web)
select c.id,m.nombre,m.descripcion,m.precio,0,0,m.imagen,false,m.extras
from carta m join public.categorias c on c.nombre=m.categoria
where not exists (select 1 from demo d where d.nombre=m.nombre)
  and not exists (select 1 from public.productos p where lower(p.nombre)=lower(m.nombre));
