-- The panel advances orders by status. Table assignment uses its own validated RPC.
revoke update on table public.pedidos from public, anon, authenticated;
grant update (estado) on table public.pedidos to authenticated;
notify pgrst, 'reload schema';
