import { sitePath } from './lib/sitePaths.js';
import React, { useEffect, useState } from 'react';
import { supabase } from './lib/supabase.js';
import { money, orderStatus } from './lib/format.js';

const pickupSteps = ['recibido', 'preparando', 'listo', 'entregado'];
const deliverySteps = ['recibido', 'preparando', 'listo', 'en_camino', 'entregado'];

const sample = { code: 'DEMO-001', estado: 'preparando', total: 28, entrega: 'recoger' };

export function OrderTracking({ demo = false }) {
  const token = location.hash.slice(1);
  const [order, setOrder] = useState(demo ? sample : null);
  const [message, setMessage] = useState(demo ? '' : 'Consultando pedido…');
  useEffect(() => {
    if (demo) return;
    if (!supabase || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(token)) {
      setMessage('Abre el enlace privado que recibiste al confirmar tu pedido.');
      return;
    }
    let active = true;
    let timer;
    const refresh = async () => {
      const { data, error } = await supabase.rpc('consultar_pedido_web', { p_token: token });
      if (!active) return;
      if (data) setOrder(data);
      setMessage(error ? 'No pudimos actualizar el estado. Reintentaremos en unos segundos.' : data ? '' : 'No encontramos el pedido.');
      if (!data || !['entregado', 'cancelado'].includes(data.estado)) timer = setTimeout(refresh, 12000);
    };
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [demo, token]);

  const delivery = order?.entrega === 'delivery';
  const steps = delivery ? deliverySteps : pickupSteps;
  const deliveryLabel = delivery ? 'Entrega a domicilio' : order?.entrega === 'mesa' ? 'En el local' : 'Para recoger';
  return <main className="auth-page"><section className="auth-card order-tracking" aria-labelledby="tracking-title">
    <img src={sitePath('/assets/atipax-mark.png')} alt="Atipax" />
    <h1 id="tracking-title">Estado de tu pedido</h1>
    {demo && <p>Demostración · Pedido de ejemplo.</p>}
    {order && <>
      <p aria-live="polite"><strong>{orderStatus[order.estado] || order.estado}</strong> · Código {order.code}</p>
      {order.estado !== 'cancelado' && <ol className="order-tracking__steps">{steps.map((status, index) =>
        <li key={status} aria-current={status === order.estado ? 'step' : undefined}
          data-reached={index <= steps.indexOf(order.estado)}>{orderStatus[status]}</li>)}</ol>}
      <p>{deliveryLabel} · {money(order.total)}</p>
    </>}
    {message && <p role="status">{message}</p>}
    <a className="secondary-button" href={sitePath('/#menu')}>Volver al menú</a>
  </section></main>;
}
