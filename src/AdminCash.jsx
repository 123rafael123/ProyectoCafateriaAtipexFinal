import { useEffect, useState } from 'react';
import { ArrowRight, Banknote, CreditCard, Landmark, QrCode, Wallet } from 'lucide-react';
import { SaleReceipt } from './SaleReceipt';
import { money } from './lib/format';
import { supabase, unwrap } from './lib/supabase';

export const paymentMethods = [
  ['efectivo', 'Efectivo', Banknote], ['qr', 'QR', QrCode],
  ['tarjeta', 'Tarjeta', CreditCard], ['transferencia', 'Transferencia', Landmark],
];

export function OrderPayment({ order, onPaid }) {
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (order.estado === 'cancelado') return null;
  if (order.pagado_en) return <div><span className="status status-listo">Pagado</span>
    <SaleReceipt saleId={order.saleId} orderId={order.id} />
  </div>;

  async function charge(event) {
    event.preventDefault();
    if (!method || busy) return;
    setBusy(true);
    setError('');
    try {
      const saleId = await unwrap(supabase.rpc('web_cobrar_pedido', { p_pedido: order.id, p_metodo: method }), null);
      await onPaid(saleId);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <form className="kiosk-payment" onSubmit={charge}>
    <span className="status status-recibido">Pendiente de pago</span>
    <label>Método de pago <select required value={method} onChange={(event) => setMethod(event.target.value)} disabled={busy}>
      <option value="">Elegir método</option>
      {paymentMethods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    {method === 'qr' && <small>Verifica el abono y el importe en la cuenta antes de confirmar.</small>}
    <button className="primary-button" disabled={busy || !method}><Wallet aria-hidden="true" /> {busy ? 'Registrando…' : 'Confirmar cobro'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function AdminCashSummary({ refresh, openSales, openPending }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    unwrap(supabase.rpc('web_resumen_caja').abortSignal(controller.signal), null)
      .then((data) => { if (!controller.signal.aborted) setResult({ data, refresh }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ error: true, refresh }); });
    return () => controller.abort();
  }, [refresh]);

  const current = result?.refresh === refresh ? result : null;
  return <section className="panel admin-cash-summary">
    <header><div><h2>Ventas y cobros</h2><p>Cobros de hoy en hora de Bolivia y pedidos pendientes de todos los canales.</p></div></header>
    {!current && <p role="status">Cargando resumen de caja…</p>}
    {current?.error && <p role="alert">No se pudo cargar el resumen. Usa Actualizar para reintentar.</p>}
    {current?.data && <>
      <div className="metric-grid">
        <article className="metric"><span>Cobrado hoy</span><b>{money(current.data.cobrado)}</b>
          <button className="secondary-button" onClick={openSales}>Ver ventas de hoy <ArrowRight aria-hidden="true" /></button>
        </article>
        <article className="metric"><span>Pendiente de cobro</span><b>{money(current.data.pendiente)}</b>
          <span>{current.data.pedidos_pendientes} pedidos</span>
          <button className="secondary-button" onClick={openPending}>Ver pedidos pendientes <ArrowRight aria-hidden="true" /></button>
        </article>
      </div>
      <h3>Ventas de hoy por método</h3>
      <ul className="admin-cash-methods">
        {paymentMethods.map(([id, label, Icon]) => <li key={id}><Icon aria-hidden="true" /><span>{label}</span>
          <strong>{money(current.data.metodos[id])}</strong></li>)}
        {Object.entries(current.data.metodos).filter(([id]) => !paymentMethods.some(([method]) => method === id))
          .map(([id, total]) => <li key={id}><Wallet aria-hidden="true" /><span>{id === 'sin_metodo' ? 'Sin método' : id}</span><strong>{money(total)}</strong></li>)}
      </ul>
    </>}
  </section>;
}
