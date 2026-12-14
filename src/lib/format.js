export const money = (value) => `Bs ${Number(value || 0).toFixed(2)}`;

export const orderRateLimitMessage = 'Hay demasiados pedidos en poco tiempo. Tu carrito sigue guardado. Espera unos minutos y vuelve a intentar.';

export const dateTime = (value) => {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-BO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/La_Paz',
  }).format(new Date(value));
};

export const orderStatus = {
  recibido: 'Recibido',
  preparando: 'Preparando',
  listo: 'Listo',
  en_camino: 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

export const nextOrderStatus = {
  recibido: 'preparando',
  preparando: 'listo',
  listo: 'entregado',
};

export function cartTotal(items) {
  return items.reduce((total, item) => total + Number(item.precio) * Number(item.cantidad), 0);
}

export function cartLimit(product) {
  if (product?.exhaustedOptions?.includes('')) return 0;
  return Math.max(0, Math.min(99, Math.floor(Number(product?.stock) || 0)));
}

export function adjustCart(items, product, change) {
  const sameLine = (item) => (item.lineId || item.id) === (product.lineId || product.id);
  const current = items.find(sameLine);
  const otherUnits = items.filter((item) => item.id === product.id && !sameLine(item))
    .reduce((sum, item) => sum + item.cantidad, 0);
  const limit = change > 0 ? Math.max(current?.cantidad || 0, cartLimit(product) - otherUnits) : current?.cantidad || 0;
  const cantidad = Math.max(0, Math.min(limit, (current?.cantidad || 0) + change));
  if (!current) return cantidad ? [...items, { ...product, cantidad }] : items;
  return items.flatMap((item) => {
    if (!sameLine(item)) return [item];
    return cantidad ? [{ ...item, cantidad }] : [];
  });
}

export function normalizeCart(items) {
  return items.map(({ id, nombre, precio, cantidad, extras }) => ({
    producto_id: id,
    nombre,
    precio_unitario: Number(precio),
    cantidad: Number(cantidad),
    ...(extras?.length ? { extras: extras.map((extra) => extra.id) } : {}),
  }));
}
