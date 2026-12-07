import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, ChefHat, Clock3, RefreshCw } from 'lucide-react';
import { useOrderAlerts } from './lib/orderAlerts';
import { supabase, unwrap } from './lib/supabase';

const stages = [['recibido','Por preparar'],['preparando','En preparación'],['listo','Listo para servir']];
const canCook = (order) => order.estado === 'recibido' && (order.origen !== 'kiosco' || Boolean(order.pagado_en));

export function KitchenQueue({ update, renderDetail }) {
  const [orders, setOrders] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [processing, setProcessing] = useState(null);
  const [error, setError] = useState('');
  const request = useRef(null);
  const { enabled, toggle, status } = useOrderAlerts(orders, canCook);
  const load = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      const rows = await unwrap(supabase.from('pedidos').select('*').in('estado', stages.map(([id]) => id))
        .order('created_at').order('id').abortSignal(controller.signal));
      if (controller.signal.aborted) return;
      setOrders(rows); setError(''); setNow(Date.now());
    } catch (failure) { if (!controller.signal.aborted) setError(failure.message); }
    finally { if (request.current === controller) request.current = null; }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    const channel = supabase.channel('cocina-atipax').on('postgres_changes', { event:'*', schema:'public', table:'pedidos' }, load).subscribe();
    return () => { clearInterval(timer); request.current?.abort(); request.current = null; supabase.removeChannel(channel); };
  }, [load]);
  const advance = async (order, next) => {
    setProcessing(order.id);
    try { await update(order, next); await load(); }
    finally { setProcessing(null); }
  };
  const held = orders?.filter((order) => order.estado === 'recibido' && !canCook(order)) ?? [];
  return <section className="panel kitchen-queue">
    <header><h2><ChefHat aria-hidden="true" /> Cola de cocina</h2><div className="chips">
      <button type="button" className="secondary-button" aria-pressed={enabled} onClick={toggle}>
        {enabled ? <Bell /> : <BellOff />} {enabled ? 'Avisos activados' : 'Activar avisos'}
      </button>
      <button type="button" className="secondary-button" onClick={load}><RefreshCw aria-hidden="true" /> Actualizar cocina</button>
    </div></header>
    {error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}
    {!orders && !error && <p role="status">Cargando cocina…</p>}
    {!!held.length && <p>{held.length} {held.length === 1 ? 'pedido de kiosco espera' : 'pedidos de kiosco esperan'} cobro en caja.</p>}
    {orders && <div className="kitchen-columns">{stages.map(([stage,label]) => {
      const visible = orders.filter((order) => order.estado === stage && (stage !== 'recibido' || canCook(order)));
      return <section key={stage} aria-label={label}><h3>{label} <small>{visible.length}</small></h3>
        {!visible.length && <p>Sin pedidos</p>}
        {visible.map((order) => <article key={order.id}>
          <div><strong>#{order.codigo || String(order.id).slice(-8)}</strong>
            <span>{order.mesa_numero ? 'Mesa ' + order.mesa_numero : order.tipo_entrega === 'delivery' ? 'Delivery' : 'Para llevar'}</span></div>
          <small><Clock3 size={15} aria-hidden="true" /> {Math.max(0, Math.floor((now - Date.parse(order.created_at)) / 60000))} min desde el ingreso</small>
          {renderDetail(order)}
          {stage !== 'listo' && <button type="button" className="primary-button" disabled={processing !== null}
            onClick={() => advance(order, stage === 'recibido' ? 'preparando' : 'listo')}>
            {stage === 'recibido' ? 'Empezar preparación' : 'Marcar listo'}
          </button>}
        </article>)}
      </section>;
    })}</div>}
  </section>;
}
