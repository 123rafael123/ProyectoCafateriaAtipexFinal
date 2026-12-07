import { sitePath } from './lib/sitePaths.js';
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
