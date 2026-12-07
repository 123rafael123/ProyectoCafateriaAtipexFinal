import { dateTime, money } from './format.js';

export async function buildSaleReceipt(sale, items, { demo = false } = {}) {
  if (sale.estado !== 'completada' || !items.length) throw new Error('El recibo requiere una venta completada con artículos.');
  const { Document, Packer, Paragraph, Table, TableCell, TableRow, WidthType, HeadingLevel, AlignmentType } = await import('docx');
  const paragraph = (text, options = {}) => new Paragraph({ text, ...options });
  const row = (values, header = false) => new TableRow({ tableHeader: header, cantSplit: true,
    children: values.map((value, index) => new TableCell({
      children: [paragraph(String(value), { alignment: index ? AlignmentType.RIGHT : AlignmentType.LEFT })],
    })),
  });
  const method = { efectivo: 'Efectivo', qr: 'QR', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 }, paragraph: { spacing: { after: 100 } } } } },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      children: [
        paragraph('Atipax Cafetería', { heading: HeadingLevel.TITLE }),
        paragraph(demo ? 'Recibo de prueba · Venta ficticia' : 'Recibo de pago', { heading: HeadingLevel.HEADING_1 }),
        paragraph('Venta ' + sale.id),
        paragraph('Fecha ' + dateTime(sale.fecha)),
        paragraph('Medio de pago ' + (method[sale.metodo_pago] || sale.metodo_pago)),
        new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: [4200, 1200, 1800, 2160],
          rows: [row(['Producto', 'Cantidad', 'P. unitario', 'Importe'], true), ...items.map((item) => {
            const extras = (item.extras_web || []).filter((extra) => extra.unidades !== 0).map((extra) => extra.nombre).filter(Boolean);
            return row([item.nombre + (extras.length ? ' (' + extras.join(', ') + ')' : ''), item.cantidad,
              money(item.precio_unitario), money(item.precio_unitario * item.cantidad)]);
          })],
        }),
        paragraph((demo ? 'Total simulado ' : 'Total pagado ') + money(sale.total), { alignment: AlignmentType.RIGHT, spacing: { before: 220 } }),
        paragraph('Comprobante interno sin validez fiscal.'),
      ],
    }],
  });
  return Packer.toBlob(doc);
}
