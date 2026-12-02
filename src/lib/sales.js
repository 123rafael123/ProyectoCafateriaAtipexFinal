import { normalizeCart } from './format';
import { supabase, unwrap } from './supabase';

export function registerSale(items, payment) {
  return unwrap(supabase.rpc('registrar_venta_pos', {
    p_items: normalizeCart(items),
    p_metodo_pago: payment,
  }), null);
}

export async function loadAvailability() {
  const { data, error } = await supabase.rpc('web_disponibilidad_productos');
  if (error?.code === 'PGRST202') return new Map();
  if (error) throw error;
  return new Map(data.map((row) => [row.producto_id, row.opciones_agotadas]));
}
