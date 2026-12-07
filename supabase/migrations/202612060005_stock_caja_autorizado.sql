begin;

do $migration$
begin
  if to_regprocedure('public.demo_pedido_estado()') is not null then
    alter function public.demo_pedido_estado() security definer;
    revoke execute on function public.demo_pedido_estado() from public, anon, authenticated;
  end if;
end;
$migration$;

commit;
