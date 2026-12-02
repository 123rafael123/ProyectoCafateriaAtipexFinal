-- Carta de demostración. Precios en bolivianos y existencias ficticias.
insert into public.categorias(nombre) values ('Emparedados'), ('Cafés'), ('Batidos'), ('Postres'), ('Helados')
on conflict (nombre) do nothing;

with carta(categoria,nombre,descripcion,precio,extras) as (values
  ('Emparedados', 'Emparedado de pollo al pesto', 'Pollo grillado, mozzarella, rúcula y pesto en pan tostado.', 29, '[{"id":"queso","nombre":"Mozzarella extra","precio":4},{"id":"palta","nombre":"Palta","precio":5}]'::jsonb),
  ('Emparedados', 'Emparedado de jamón y queso', 'Jamón y queso fundido en pan de masa madre.', 24, '[{"id":"queso","nombre":"Queso extra","precio":4}]'::jsonb),
  ('Emparedados', 'Emparedado caprese', 'Tomate, mozzarella, albahaca y aceite de oliva en focaccia.', 27, '[{"id":"palta","nombre":"Palta","precio":5}]'::jsonb),
  ('Cafés', 'Latte de vainilla', 'Espresso y leche vaporizada con vainilla.', 22, '[{"id":"shot","nombre":"Shot de espresso","precio":4},{"id":"avena","nombre":"Bebida de avena","precio":5}]'::jsonb),
  ('Cafés', 'Caramel macchiato', 'Leche vaporizada y espresso con un toque de caramelo.', 24, '[{"id":"shot","nombre":"Shot de espresso","precio":4}]'::jsonb),
  ('Cafés', 'Cortado Atipax', 'Espresso con un toque de leche vaporizada.', 15, '[{"id":"shot","nombre":"Shot de espresso","precio":4}]'::jsonb),
  ('Batidos', 'Batido de frutilla', 'Frutilla y leche batidas con helado de vainilla.', 24, '[{"id":"crema","nombre":"Crema batida","precio":3}]'::jsonb),
  ('Batidos', 'Batido de chocolate y banana', 'Banana, cacao y leche. Cremoso y frío.', 25, '[{"id":"crema","nombre":"Crema batida","precio":3}]'::jsonb),
  ('Batidos', 'Batido de mango y maracuyá', 'Mango y maracuyá licuados con hielo.', 24, '[{"id":"mango","nombre":"Mango extra","precio":4}]'::jsonb),
  ('Postres', 'Tres leches', 'Bizcocho húmedo con tres leches y crema.', 19, '[]'::jsonb),
  ('Postres', 'Tiramisú en vaso', 'Capas de bizcocho con café, crema y cacao.', 23, '[]'::jsonb),
  ('Postres', 'Galleta con chispas de chocolate', 'Galleta horneada con centro suave y chispas de chocolate.', 10, '[]'::jsonb),
  ('Helados', 'Copa de vainilla y caramelo', 'Helado de vainilla con salsa de caramelo.', 18, '[{"id":"bola","nombre":"Bola extra de vainilla","precio":7}]'::jsonb),
  ('Helados', 'Copa de chocolate', 'Helado de chocolate con salsa de cacao.', 20, '[{"id":"bola","nombre":"Bola extra de chocolate","precio":7}]'::jsonb),
  ('Helados', 'Sorbete de maracuyá', 'Sorbete frutal de maracuyá servido en copa.', 17, '[{"id":"bola","nombre":"Bola extra de maracuyá","precio":7}]'::jsonb)
)
insert into public.productos(categoria_id,nombre,descripcion,precio,stock,stock_minimo,activo,extras_web)
select c.id,m.nombre,m.descripcion,m.precio,12,3,true,m.extras
from carta m join public.categorias c on c.nombre=m.categoria
where not exists (select 1 from public.productos p where lower(p.nombre)=lower(m.nombre));
