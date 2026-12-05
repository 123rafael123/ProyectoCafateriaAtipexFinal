import { createClient } from '@supabase/supabase-js';
import { publicDemo } from './sitePaths.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

function demoFetch(input, init) {
  const request = new Request(input, init);
  const path = new URL(request.url).pathname;
  if ((request.method === 'GET' && path.startsWith('/rest/v1/')) ||
      (request.method === 'POST' && path === '/rest/v1/rpc/web_disponibilidad_productos')) {
    return fetch(request);
  }
  return Promise.resolve(new Response(JSON.stringify({
    message: 'Esta demostración no envía pedidos ni modifica los datos.',
  }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
}

export const supabase = url && key
  ? createClient(url, key, publicDemo ? {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: demoFetch },
  } : { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export async function unwrap(request, fallback = []) {
  const { data, error } = await request;
  if (error) throw error;
  return data ?? fallback;
}
