import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://ewsmjponrzfmhkirmxgn.supabase.co';
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_mtx9MSUYNl1yzkBCauTtCQ_XsoTwYbf';
export const db = createClient(url, key, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

export function watchAuth() {
  const sync = (state) => state === 'active' ? db.auth.startAutoRefresh() : db.auth.stopAutoRefresh();
  sync(AppState.currentState);
  const subscription = AppState.addEventListener('change', sync);
  return () => { subscription.remove(); db.auth.stopAutoRefresh(); };
}

export async function read(request) {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return data;
}

export async function getProfile(user) {
  const ownProfile = () => read(db.from('perfiles_web').select('nombre,rol,activo').eq('user_id', user.id).maybeSingle());
  const profile = await ownProfile();
  if (profile || !user.user_metadata?.nombre) return profile;
  await read(db.rpc('mobile_crear_perfil', { p_nombre: user.user_metadata.nombre }));
  return ownProfile();
}

export async function getCatalog() {
  const [products, availability] = await Promise.all([
    read(db.from('productos').select('id,nombre,descripcion,categoria,precio,stock,imagen_url,extras_web').eq('activo', true).order('nombre')),
    read(db.rpc('web_disponibilidad_productos')),
  ]);
  const unavailable = new Map((availability ?? []).map((row) => [row.producto_id, row.opciones_agotadas]));
  return products.map((product) => ({ ...product, exhaustedOptions: unavailable.get(product.id) }));
}
