import { useState } from 'react';
import { supabase, unwrap } from './lib/supabase';
import { buildSaleReceipt } from './lib/receipt';

export function SaleReceipt({ saleId, orderId, demoSale }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    setBusy(true);
    setError('');
    try {
      const sale = demoSale ?? await unwrap(supabase.from('ventas').select('id,fecha,total,metodo_pago,estado')
        .eq(saleId ? 'id' : 'pedido_id', saleId ?? orderId).single(), null);
      const items = demoSale ? demoSale.venta_items_web : await unwrap(
        supabase.from('venta_items_web').select('nombre,cantidad,precio_unitario,extras_web').eq('venta_id', sale.id).order('id'));
      const url = URL.createObjectURL(await buildSaleReceipt(sale, items, { demo: Boolean(demoSale) }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'atipax-recibo-' + sale.id + '.docx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <div>
    <button className="secondary-button" type="button" disabled={busy} onClick={download}>
      {busy ? 'Preparando Word…' : demoSale ? 'Recibo Word de prueba' : 'Recibo Word'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
