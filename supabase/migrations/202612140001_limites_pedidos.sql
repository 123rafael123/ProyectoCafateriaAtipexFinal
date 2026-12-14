begin;

create schema if not exists private;

create table private.atipax_cuota_pedidos (
  creado_en timestamptz not null,
  red text,
  telefono text,
  cliente uuid
);

alter table private.atipax_cuota_pedidos enable row level security;
revoke all on private.atipax_cuota_pedidos from public, anon, authenticated;
create index atipax_cuota_pedidos_fecha on private.atipax_cuota_pedidos(creado_en);

-- Los RPC de cada canal resuelven los reintentos antes de entrar a esta función común.
-- La función con seguimiento existe tanto en producción como en las instalaciones nuevas.
alter function public.crear_pedido_web_seguible(text,text,text,text,jsonb) set schema private;
revoke all on function private.crear_pedido_web_seguible(text,text,text,text,jsonb) from public, anon, authenticated;
do $$
begin
  if to_regprocedure('public.crear_pedido_web(text,text,text,text,jsonb)') is not null then
    revoke all on function public.crear_pedido_web(text,text,text,text,jsonb) from public, anon, authenticated;
  end if;
end
$$;

create function public.crear_pedido_web_seguible(
  p_cliente_nombre text,
  p_cliente_telefono text,
  p_tipo_entrega text,
  p_notas text,
  p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  momento timestamptz;
  direccion text := nullif(current_setting('request.headers', true), '')::jsonb->>'cf-connecting-ip';
  ip inet;
  red_hash text;
  telefono_normalizado text := regexp_replace(coalesce(p_cliente_telefono, ''), '[^0-9]', '', 'g');
  telefono_hash text;
  recientes integer;
  ventana integer;
  misma_red integer;
  mismo_telefono integer;
  mismo_cliente integer;
begin
  if public.web_rol() in ('admin', 'vendedor', 'mesero') then
    return private.crear_pedido_web_seguible(p_cliente_nombre, p_cliente_telefono, p_tipo_entrega, p_notas, p_items);
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Pedido inválido'; end if;
  if jsonb_array_length(p_items) not between 1 and 50 or pg_column_size(p_items) > 65536 then
    raise exception 'El pedido supera el tamaño permitido';
  end if;

  -- Supabase Hosted escribe cf-connecting-ip. Si falta o no es una IP, se comparte una cuota.
  if direccion is not null and pg_input_is_valid(direccion, 'inet') then
    ip := direccion::inet;
    red_hash := md5(network(set_masklen(ip, case when family(ip) = 6 then 64 else 32 end))::text);
  else
    red_hash := 'sin-direccion';
  end if;
  if char_length(telefono_normalizado) = 11 and left(telefono_normalizado, 3) = '591' then
    telefono_normalizado := right(telefono_normalizado, 8);
  end if;
  if telefono_normalizado <> '' and telefono_normalizado <> '00000000' then
    telefono_hash := md5(telefono_normalizado);
  end if;

  -- El bloqueo transaccional hace que Web, Kiosco y Móvil compartan el cupo bajo concurrencia.
  perform pg_advisory_xact_lock(1931048842, 71);
  momento := clock_timestamp();
  select count(*) filter (where creado_en > momento - interval '1 minute'),
    count(*),
    count(*) filter (where red = red_hash and creado_en > momento - interval '2 minutes'),
    count(*) filter (where telefono = telefono_hash),
    count(*) filter (where cliente = actor)
  into recientes, ventana, misma_red, mismo_telefono, mismo_cliente
  from private.atipax_cuota_pedidos
  where creado_en > momento - interval '10 minutes';

  if recientes >= 40 or ventana >= 120 or misma_red >= 12 or mismo_telefono >= 4 or mismo_cliente >= 5 then
    raise sqlstate 'PT429' using message = 'Hay demasiados pedidos en poco tiempo. Espera unos minutos y vuelve a intentar.';
  end if;

  delete from private.atipax_cuota_pedidos where creado_en <= momento - interval '10 minutes';
  insert into private.atipax_cuota_pedidos(creado_en, red, telefono, cliente)
  values (momento, red_hash, telefono_hash, actor);

  return private.crear_pedido_web_seguible(p_cliente_nombre, p_cliente_telefono, p_tipo_entrega, p_notas, p_items);
end;
$$;

revoke all on function public.crear_pedido_web_seguible(text,text,text,text,jsonb) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
