-- Each additive flavor has its own quantity group, independent of other flavors.
with additions as (
  select p.id, e, ord, coalesce(e->>'variante',e->>'nombre') as label
  from public.productos p
  cross join lateral jsonb_array_elements(p.extras_web) with ordinality as x(e,ord)
  where e->>'grupo' in ('Aderezo','Salsa extra') and e->>'unidades'='1'
), expanded as (
  select a.id,a.ord,n,
    a.e || jsonb_build_object(
      'id', case when n=1 then a.e->>'id' else (a.e->>'id') || '_porciones_' || n end,
      'grupo',(a.e->>'grupo') || ' · ' || a.label,'seccion',a.e->>'grupo',
      'variante',a.label,'unidades',n,'predeterminado',n=0,
      'nombre',case when n=0 then 'Sin ' || lower(a.label) when n=1 then a.label else a.label || ' × ' || n end,
      'precio',(a.e->>'precio')::numeric*n
    ) as option
  from additions a cross join generate_series(0,2) n
), recipes as (
  insert into public.recetas_web(producto_id,extra_id,ingrediente_id,cantidad)
  select a.id,(a.e->>'id') || '_porciones_2',r.ingrediente_id,r.cantidad*2
  from additions a join public.recetas_web r on r.producto_id=a.id and r.extra_id=a.e->>'id'
  on conflict do nothing returning producto_id
)
update public.productos p set extras_web =
  coalesce((select jsonb_agg(e order by ord)
    from jsonb_array_elements(p.extras_web) with ordinality as x(e,ord)
    where coalesce(e->>'grupo','') not in ('Aderezo','Salsa extra')), '[]'::jsonb)
  || (select jsonb_agg(option order by ord,n) from expanded where id=p.id)
where exists(select 1 from expanded where id=p.id);
