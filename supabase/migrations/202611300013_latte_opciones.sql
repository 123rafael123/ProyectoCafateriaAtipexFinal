-- Latte de demostración con sustituciones y porciones por variante.
insert into public.categorias(nombre) values ('Cafés') on conflict (nombre) do nothing;
insert into public.ingredientes_web(nombre,unidad,stock) values
  ('Café blend de la casa','g',3600),('Café de temporada','g',2400),
  ('Leche entera','ml',12000),('Leche deslactosada','ml',12000),('Bebida de avena','ml',12000),
  ('Azúcar blanca','g',1500),('Azúcar morena','g',1500),('Edulcorante','unidad',200)
on conflict (nombre) do nothing;

insert into public.productos(id,categoria_id,nombre,descripcion,precio,stock,stock_minimo,activo,extras_web)
select 'a7130000-0000-4000-8000-000000000013',id,'Latte a tu gusto',
  'Espresso con leche cremosa. Elige el grano, la leche y cómo endulzarlo.',22,30,5,true,
  '[{"id":"atipax_blend","nombre":"Blend de la casa","grupo":"Café","variante":"Blend de la casa","unidades":1,"precio":0,"predeterminado":true},{"id":"atipax_temporada","nombre":"Grano de temporada","grupo":"Café","variante":"Grano de temporada","unidades":1,"precio":3},{"id":"atipax_entera","nombre":"Entera","grupo":"Leche","variante":"Entera","unidades":1,"precio":0,"predeterminado":true},{"id":"atipax_deslactosada","nombre":"Deslactosada","grupo":"Leche","variante":"Deslactosada","unidades":1,"precio":2},{"id":"atipax_avena","nombre":"Avena","grupo":"Leche","variante":"Avena","unidades":1,"precio":5},{"id":"atipax_sin_dulce","nombre":"Sin endulzar","grupo":"Endulzante","variante":"Sin endulzar","unidades":0,"precio":0,"predeterminado":true},{"id":"atipax_blanca_1","nombre":"Azúcar blanca","grupo":"Endulzante","variante":"Azúcar blanca","unidades":1,"precio":0},{"id":"atipax_blanca_2","nombre":"Azúcar blanca × 2","grupo":"Endulzante","variante":"Azúcar blanca","unidades":2,"precio":0},{"id":"atipax_blanca_3","nombre":"Azúcar blanca × 3","grupo":"Endulzante","variante":"Azúcar blanca","unidades":3,"precio":0},{"id":"atipax_blanca_4","nombre":"Azúcar blanca × 4","grupo":"Endulzante","variante":"Azúcar blanca","unidades":4,"precio":0},{"id":"atipax_blanca_5","nombre":"Azúcar blanca × 5","grupo":"Endulzante","variante":"Azúcar blanca","unidades":5,"precio":0},{"id":"atipax_morena_1","nombre":"Azúcar morena","grupo":"Endulzante","variante":"Azúcar morena","unidades":1,"precio":1},{"id":"atipax_morena_2","nombre":"Azúcar morena × 2","grupo":"Endulzante","variante":"Azúcar morena","unidades":2,"precio":2},{"id":"atipax_morena_3","nombre":"Azúcar morena × 3","grupo":"Endulzante","variante":"Azúcar morena","unidades":3,"precio":3},{"id":"atipax_morena_4","nombre":"Azúcar morena × 4","grupo":"Endulzante","variante":"Azúcar morena","unidades":4,"precio":4},{"id":"atipax_morena_5","nombre":"Azúcar morena × 5","grupo":"Endulzante","variante":"Azúcar morena","unidades":5,"precio":5},{"id":"atipax_edulcorante_1","nombre":"Edulcorante","grupo":"Endulzante","variante":"Edulcorante","unidades":1,"precio":0},{"id":"atipax_edulcorante_2","nombre":"Edulcorante × 2","grupo":"Endulzante","variante":"Edulcorante","unidades":2,"precio":0},{"id":"atipax_edulcorante_3","nombre":"Edulcorante × 3","grupo":"Endulzante","variante":"Edulcorante","unidades":3,"precio":0},{"id":"atipax_sin_shot","nombre":"Sin shots extra","grupo":"Shots extra","variante":"Sin shots extra","unidades":0,"precio":0,"predeterminado":true},{"id":"atipax_shot_1","nombre":"Shot del blend de la casa","grupo":"Shots extra","variante":"Shot del blend de la casa","unidades":1,"precio":4},{"id":"atipax_shot_2","nombre":"Shot del blend de la casa × 2","grupo":"Shots extra","variante":"Shot del blend de la casa","unidades":2,"precio":8},{"id":"atipax_shot_3","nombre":"Shot del blend de la casa × 3","grupo":"Shots extra","variante":"Shot del blend de la casa","unidades":3,"precio":12}]'::jsonb
from public.categorias where nombre='Cafés'
on conflict (id) do nothing;

insert into public.recetas_web(producto_id, extra_id, ingrediente_id, cantidad)
select 'a7130000-0000-4000-8000-000000000013', opciones.extra, i.id, opciones.cantidad
from (values
  ('atipax_blend','Café blend de la casa',18),
  ('atipax_temporada','Café de temporada',18),
  ('atipax_entera','Leche entera',200),
  ('atipax_deslactosada','Leche deslactosada',200),
  ('atipax_avena','Bebida de avena',200),
  ('atipax_blanca_1','Azúcar blanca',4),
  ('atipax_blanca_2','Azúcar blanca',8),
  ('atipax_blanca_3','Azúcar blanca',12),
  ('atipax_blanca_4','Azúcar blanca',16),
  ('atipax_blanca_5','Azúcar blanca',20),
  ('atipax_morena_1','Azúcar morena',4),
  ('atipax_morena_2','Azúcar morena',8),
  ('atipax_morena_3','Azúcar morena',12),
  ('atipax_morena_4','Azúcar morena',16),
  ('atipax_morena_5','Azúcar morena',20),
  ('atipax_edulcorante_1','Edulcorante',1),
  ('atipax_edulcorante_2','Edulcorante',2),
  ('atipax_edulcorante_3','Edulcorante',3),
  ('atipax_shot_1','Café blend de la casa',18),
  ('atipax_shot_2','Café blend de la casa',36),
  ('atipax_shot_3','Café blend de la casa',54)
) opciones(extra, ingrediente, cantidad)
join public.ingredientes_web i on i.nombre = opciones.ingrediente
on conflict do nothing;

create function public.web_validar_grupos_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
declare catalogo jsonb;
begin
  select extras_web into catalogo from public.productos where id::text = new.producto_id;
  if exists (
    select 1 from jsonb_array_elements(catalogo) opcion
    where opcion->>'grupo' is not null
    group by opcion->>'grupo'
    having count(*) filter (where exists (
      select 1 from jsonb_array_elements(new.extras_web) elegida
      where elegida->>'id' = opcion->>'id'
    )) <> 1
  ) then
    raise exception 'Elige una opción por cada grupo del producto';
  end if;
  return new;
end $$;
revoke execute on function public.web_validar_grupos_extras() from public, anon, authenticated;
create trigger validar_grupos_extras before insert on public.pedido_items_web
for each row execute function public.web_validar_grupos_extras();

-- En mostrador se usa la configuración estándar de cada grupo.
create or replace function public.registrar_venta_pos(p_items jsonb, p_metodo_pago text default 'efectivo')
returns text language plpgsql security definer set search_path = '' as $$
declare venta text;
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then
    raise exception 'Acceso no autorizado';
  end if;
  if p_metodo_pago is null or p_metodo_pago not in ('efectivo','qr','tarjeta','transferencia') then
    raise exception 'Método de pago inválido';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Formato de venta inválido'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) item
             where coalesce((item->>'cantidad')::integer, 0) not between 1 and 99
                or coalesce(item->'extras','[]'::jsonb) <> '[]'::jsonb) then
    raise exception 'Artículos de caja inválidos';
  end if;
  venta := public.web_registrar_venta_pos_base(
    (select coalesce(jsonb_agg(item order by item->>'producto_id'), '[]'::jsonb)
     from jsonb_array_elements(p_items) item), p_metodo_pago);
  perform public.web_consumir_ingredientes((
    select jsonb_agg(item || jsonb_build_object('extras', (
      select coalesce(jsonb_agg(opcion), '[]'::jsonb)
      from public.productos p cross join lateral jsonb_array_elements(p.extras_web) opcion
      where p.id::text = item->>'producto_id' and opcion @> '{"predeterminado":true}'
    )))
    from jsonb_array_elements(p_items) item
  ));
  return venta;
end $$;
