export const salesTimeZone = 'America/La_Paz';

export function salesDay(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: salesTimeZone }).format(date);
}

export function shiftSalesDay(day, offset) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function salesBounds(from, to) {
  // Bolivia uses UTC−04:00 year-round.
  return [from + 'T00:00:00-04:00', shiftSalesDay(to, 1) + 'T00:00:00-04:00'];
}

export function summarizeSales(sales) {
  const products = new Map();
  let total = 0;
  let units = 0;
  let withoutItems = 0;

  for (const sale of sales) {
    total += Math.round(Number(sale.total) * 100);
    const items = sale.venta_items_web ?? [];
    if (!items.length) withoutItems++;
    for (const item of items) {
      const current = products.get(item.producto_id) ?? { id: item.producto_id, name: item.nombre, units: 0, cents: 0 };
      current.units += item.cantidad;
      current.cents += Math.round(Number(item.precio_unitario) * 100) * item.cantidad;
      units += item.cantidad;
      products.set(item.producto_id, current);
    }
  }
  return {
    total: total / 100,
    units,
    withoutItems,
    products: [...products.values()].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, 'es')),
  };
}
