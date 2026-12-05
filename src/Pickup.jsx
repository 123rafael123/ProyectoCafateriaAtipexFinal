import { sitePath } from './lib/sitePaths.js';
import { SaleReceipt } from './SaleReceipt';
import { useEffect, useState } from 'react';
import { supabase, unwrap } from './lib/supabase';

export function Pickup() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const orders = await unwrap(supabase.rpc('web_turnos_retiro'));
        if (active) { setRows(orders); setError(''); }
      } catch { if (active) { setRows([]); setError('No pudimos actualizar los turnos. Reintentando…'); } }
    };
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => { active = false; clearInterval(interval); };
  }, []);
  return <main className="kiosk">
    <header className="kiosk-header"><img src={sitePath('/assets/atipax-mark.png')} alt="" /><strong>ATIPAX <span>CAFETERÍA</span></strong></header>
    <section className="kiosk-menu">
      <h1>Retiro de pedidos</h1>
      {error && <p role="alert">{error}</p>}
      <div className="kiosk-modes" aria-live="polite">
        {[['preparando','En preparación'],['listo','Listos para recoger']].map(([state, label]) =>
          <section className="panel pickup-column" key={state}>
            <h2>{label}</h2>
            {rows.some((row) => row.estado === state)
              ? <ul>{rows.filter((row) => row.estado === state).map((row) => <li key={row.codigo}>{row.codigo}</li>)}</ul>
              : <p>Por ahora, ningún pedido.</p>}
          </section>)}
      </div>
    </section>
  </main>;
}

export function KioskPayment({ order, onPaid }) {
  const [method, setMethod] = useState('efectivo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (order.pagado_en) return <div><span className="status status-listo">Pagado</span><SaleReceipt kioskOrderId={order.id} /></div>;
  if (order.estado === 'cancelado') return null;
  const charge = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await unwrap(supabase.rpc('cobrar_pedido_kiosco', { p_pedido: order.id, p_metodo: method }), null);
      await onPaid();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  return <form className="kiosk-payment" onSubmit={charge}>
    <span className="status status-recibido">Pendiente de pago</span>
    <label>Método <select value={method} onChange={(event) => setMethod(event.target.value)} disabled={busy}>
      <option value="efectivo">Efectivo</option><option value="qr">QR</option>
      <option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option>
    </select></label>
    {method === 'qr' && <small>Verifica el abono y el importe en la cuenta del negocio antes de confirmar.</small>}
    <button className="primary-button" disabled={busy}>{busy ? 'Registrando…' : 'Confirmar cobro'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
