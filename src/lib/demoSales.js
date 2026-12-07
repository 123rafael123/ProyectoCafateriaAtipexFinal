import { salesDay, shiftSalesDay } from './salesReport.js';

const menu = {
  capuchino: ['Capuchino', 16],
  brownie: ['Brownie', 12],
  espresso: ['Espresso', 10],
  emparedado: ['Emparedado de pollo', 25],
  batido: ['Batido de frutilla', 24],
};

const examples = [
  [0, '11:30', 'qr', [['capuchino', 2], ['brownie', 1]]],
  [0, '08:15', 'efectivo', [['espresso', 1]]],
  [-1, '14:20', 'tarjeta', [['emparedado', 2], ['batido', 1]]],
  [-3, '16:45', 'efectivo', [['brownie', 2], ['espresso', 1]]],
  [-10, '10:10', 'qr', [['capuchino', 1], ['emparedado', 1]]],
];

export function demoSales(from, to, today = salesDay()) {
  return examples.flatMap(([offset, time, method, lines], index) => {
    const day = shiftSalesDay(today, offset);
    if (day < from || day > to) return [];
    const items = lines.map(([product, units]) => ({
      id: product, producto_id: product, nombre: menu[product][0],
      cantidad: units, precio_unitario: menu[product][1],
    }));
    return [{
      id: 'DEMO-' + (index + 1),
      fecha: day + 'T' + time + ':00-04:00',
      estado: 'completada',
      metodo_pago: method,
      total: items.reduce((total, item) => total + item.precio_unitario * item.cantidad, 0),
      venta_items_web: items,
    }];
  });
}
