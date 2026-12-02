update public.productos p
set extras_web = p.extras_web || (
  select jsonb_agg(jsonb_build_object('id','azucar_'||n,'nombre',n||' porciones de azúcar extra','precio',(e->>'precio')::numeric*n) order by n)
  from jsonb_array_elements(p.extras_web) e cross join generate_series(2,5) n
  where e->>'id'='azucar'
)
where p.extras_web @> '[{"id":"azucar"}]' and not p.extras_web @> '[{"id":"azucar_2"}]';
