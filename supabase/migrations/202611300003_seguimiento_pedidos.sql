create or replace function public.crear_pedido_web_seguible(
  p_cliente_nombre text, p_cliente_telefono text, p_tipo_entrega text, p_notas text, p_items jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  codigo_pedido text;
  token uuid := gen_random_uuid();
  inicio timestamptz := now();
begin
  codigo_pedido := public.crear_pedido_web(p_cliente_nombre, p_cliente_telefono, p_tipo_entrega, p_notas, p_items);
  insert into public.seguimiento_web(token, pedido_id)
  select token, id::text from public.pedidos where codigo = codigo_pedido and created_at = inicio;
  if not found then raise exception 'No se pudo guardar el seguimiento'; end if;
  return jsonb_build_object('code', codigo_pedido, 'token', token);
end $$;

create table if not exists public.seguimiento_web (
  token uuid primary key,
  pedido_id text not null unique
);
alter table public.seguimiento_web enable row level security;
revoke all on public.seguimiento_web from public, anon, authenticated;

create or replace function public.consultar_pedido_web(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', p.codigo, 'estado', p.estado, 'total', p.total, 'entrega', p.tipo_entrega)
  from public.seguimiento_web s join public.pedidos p on p.id::text = s.pedido_id
  where s.token = p_token;
$$;
revoke execute on function public.crear_pedido_web_seguible(text,text,text,text,jsonb) from public;
revoke execute on function public.consultar_pedido_web(uuid) from public;
grant execute on function public.crear_pedido_web_seguible(text,text,text,text,jsonb) to anon, authenticated;
grant execute on function public.consultar_pedido_web(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
