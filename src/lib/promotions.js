import { unwrap } from './supabase';

export function fetchPromotions(client) {
  if (!client) return Promise.resolve([]);
  const now = new Date().toISOString();
  return unwrap(client.from('promociones_web').select('id,titulo,descripcion,codigo,descuento')
    .eq('activo', true).lte('empieza_en',now).or('termina_en.is.null,termina_en.gt.' + now)
    .order('empieza_en',{ascending:false}).limit(8));
}

export function discountedCartTotal(cart, discount = 0) {
  const rate = 10000 - Math.round(discount * 100);
  return cart.reduce((total, item) => total + Math.round(Math.round(Number(item.precio) * 100) * rate / 10000) * item.cantidad, 0) / 100;
}
