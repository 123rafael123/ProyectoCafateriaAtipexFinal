import { useOrderAlerts } from './lib/orderAlerts';
import { WaiterOrder } from './WaiterOrder';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Bike, LogOut, RefreshCw, Utensils } from 'lucide-react';
import { dateTime, orderStatus } from './lib/format.js';
import { supabase, unwrap } from './lib/supabase.js';
import './staff-mobile.css';

const refreshInterval = 12000;
const readyToServe = (order) => order.estado === 'listo';
const activeStates = ['listo', 'en_camino', 'preparando', 'recibido', 'entregado', 'cancelado'];

function OrderItems({ orderId }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    unwrap(supabase.rpc('web_items_pedido_mesero', { p_pedido: orderId }))
      .then((items) => { if (active) setResult({ items }); })
      .catch(({ message }) => { if (active) setResult({ error: message }); });
    return () => { active = false; };
  }, [orderId]);

  if (!result) return <p role="status">Cargando productos…</p>;
  if (result.error) return <p className="alert" role="alert">{result.error}</p>;
  if (!result.items.length) return <p>Este pedido no tiene productos detallados.</p>;
  return <ul className="staff-mobile__items">{result.items.map((item) => {
    const extras = item.extras_web?.filter((extra) => extra.unidades !== 0 && !/^sin /i.test(extra.nombre || ''));
    return <li key={item.id}>
      <strong>{item.cantidad} × {item.nombre}</strong>
      {!!extras?.length && <small>{extras.map(({ nombre }) => nombre).join(', ')}</small>}
    </li>;
  })}</ul>;
}

function StaffOrder({ order, delivery, saving, onAdvance, onRound }) {
  const [expanded, setExpanded] = useState(false);
  const destination = delivery ? order.direccion_entrega : order.mesa_numero ? 'Mesa ' + order.mesa_numero : 'Mesa por asignar';
  const phone = order.cliente_telefono?.replace(/[^+\d]/g, '');
  const move = delivery && order.estado === 'listo'
    ? { status: 'en_camino', label: 'Iniciar entrega' }
    : ((!delivery && order.estado === 'listo' && (order.origen !== 'kiosco' || order.pagado_en)) || (delivery && order.estado === 'en_camino'))
      ? { status: 'entregado', label: 'Marcar entregado' } : null;

  return <article className="staff-mobile__order">
    <div className="staff-mobile__order-head">
      <div><strong>#{order.codigo || order.id}</strong><small>{dateTime(order.created_at)}</small></div>
      <span className={'staff-mobile__status staff-mobile__status--' + order.estado}>
        {orderStatus[order.estado] || order.estado}
      </span>
    </div>
    <p className="staff-mobile__destination">{destination || (order.estado === 'entregado' ? 'Entrega completada' : 'Dirección por confirmar')}</p>
    {delivery && order.cliente_nombre && <p>{order.cliente_nombre}</p>}
    {delivery && phone && <a className="secondary-button" href={'tel:' + phone}>Llamar al cliente</a>}
    {!delivery && order.origen === 'kiosco' && !order.pagado_en && <p>Pendiente de pago en caja</p>}
    {!delivery && <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>Ver productos</summary>
      {expanded && <OrderItems orderId={order.id} />}
    </details>}
    {!delivery && order.mesa_numero && ['recibido','preparando','listo'].includes(order.estado) && <button type="button"
      className="secondary-button" disabled={saving} onClick={() => onRound(order.mesa_numero)}>Agregar ronda</button>}
    {order.notas && <p><b>Indicaciones</b> {order.notas}</p>}
    {move && <button className="primary-button" type="button" disabled={saving}
      onClick={() => onAdvance(order, move.status)}>{move.label}</button>}
  </article>;
}

export function StaffMobile({ profile, onLogout }) {
  const delivery = profile.rol === 'delivery';
  const readRpc = delivery ? 'web_pedidos_delivery' : 'web_pedidos_mesero';
  const updateRpc = delivery ? 'web_avanzar_pedido_delivery' : 'web_avanzar_pedido_mesero';
  const [orders, setOrders] = useState(null);
  const serviceAlerts = useOrderAlerts(delivery ? null : orders, readyToServe);
  const [takingOrder, setTakingOrder] = useState(false);
  const [initialTable, setInitialTable] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const pendingRead = useRef(null);
  const generation = useRef(0);
  const pendingUpdate = useRef(false);

  const load = useCallback(async () => {
    if (pendingRead.current) return;
    const controller = new AbortController();
    const requestGeneration = generation.current;
    pendingRead.current = controller;
    try {
      const rows = await unwrap(supabase.rpc(readRpc).abortSignal(controller.signal));
      if (generation.current !== requestGeneration) return;
      setOrders(rows);
      setError('');
    } catch ({ message }) {
      if (!controller.signal.aborted && generation.current === requestGeneration) {
        setOrders([]);
        setError(message);
      }
    } finally {
      if (pendingRead.current === controller) pendingRead.current = null;
    }
  }, [readRpc]);

  useEffect(() => {
    function syncWhenVisible() {
      if (!document.hidden && !pendingUpdate.current) void load();
    }
    void load();
    const timer = setInterval(syncWhenVisible, refreshInterval);
    const channel = delivery ? null : supabase.channel('mesero-pedidos').on('postgres_changes',
      { event:'*', schema:'public', table:'pedidos' }, syncWhenVisible).subscribe();
    document.addEventListener('visibilitychange', syncWhenVisible);
    return () => {
      generation.current += 1;
      pendingRead.current?.abort();
      pendingRead.current = null;
      clearInterval(timer);
      if (channel) supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', syncWhenVisible);
    };
  }, [load, delivery]);

  async function advance(order, nextStatus) {
    if (pendingUpdate.current) return;
    pendingUpdate.current = true;
    generation.current += 1;
    const requestGeneration = generation.current;
    pendingRead.current?.abort();
    pendingRead.current = null;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await unwrap(supabase.rpc(updateRpc, { p_pedido: order.id, p_estado: nextStatus }));
      if (generation.current !== requestGeneration) return;
      setNotice(nextStatus === 'en_camino' ? 'Entrega en camino.' : 'Pedido entregado.');
      await load();
    } catch ({ message }) {
      if (generation.current === requestGeneration) {
        await load();
        setError(message);
      }
    } finally {
      pendingUpdate.current = false;
      if (generation.current === requestGeneration) setSaving(false);
    }
  }

  const sorted = orders?.toSorted((a, b) => activeStates.indexOf(a.estado) - activeStates.indexOf(b.estado)
    || Date.parse(a.created_at) - Date.parse(b.created_at));
  const Icon = delivery ? Bike : Utensils;
  return <main className="staff-mobile">
    <header className="staff-mobile__header">
      <div><span className="eyebrow">ATIPAX CAFETERÍA</span><h1><Icon aria-hidden="true" /> {delivery ? 'Mis entregas' : 'Pedidos de mesa'}</h1>
        {profile.nombre && <p>{profile.nombre}</p>}
      </div>
      <button className="secondary-button" type="button" onClick={onLogout}><LogOut aria-hidden="true" /> Salir</button>
    </header>
    {!delivery && takingOrder && <WaiterOrder key={initialTable ?? "new"} initialTable={initialTable} onClose={() => setTakingOrder(false)} onCreated={(code) => {
      setTakingOrder(false);
      setNotice('Pedido #' + code + ' enviado.');
      pendingRead.current?.abort();
      pendingRead.current = null;
      generation.current += 1;
      void load();
    }} />}
    {!delivery && !takingOrder && <button className="primary-button" type="button"
      onClick={() => { setNotice(''); setInitialTable(null); setTakingOrder(true); }}>Nuevo pedido</button>}
    <div className="staff-mobile__toolbar">
      <p>{delivery ? 'Entregas que te asignó caja' : 'Pedidos del salón'}</p>
      <button className="secondary-button" type="button" onClick={load} disabled={saving}>
        <RefreshCw aria-hidden="true" /> Actualizar
      </button>
    </div>
    {!delivery && <button type="button" className="secondary-button" aria-pressed={serviceAlerts.enabled} onClick={serviceAlerts.toggle}>
      <Bell aria-hidden="true" /> {serviceAlerts.enabled ? 'Avisos para servir activados' : 'Activar aviso cuando esté listo'}
    </button>}
    {serviceAlerts.status && <p role="status">{serviceAlerts.status}</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    {!orders && <p role="status">Cargando pedidos…</p>}
    {!!sorted?.length && <div className="staff-mobile__orders">
      {sorted.map((order) => <StaffOrder key={order.id} order={order}
        delivery={delivery} saving={saving} onAdvance={advance}
        onRound={(table) => { setNotice(''); setInitialTable(table); setTakingOrder(true); }} />)}
    </div>}
    {sorted?.length === 0 && !error && <p className="staff-mobile__empty"><Bell aria-hidden="true" />
      {delivery ? 'Todavía no tienes entregas asignadas.' : 'No hay pedidos de mesa pendientes.'}
    </p>}
  </main>;
}

export function DeliveryDispatch({ order, onAssigned }) {
  const [riders, setRiders] = useState(null);
  const [rider, setRider] = useState(order.repartidor_id || '');
  const [address, setAddress] = useState(order.direccion_entrega || '');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);

  async function open(event) {
    if (!event.currentTarget.open || loading) return;
    setLoading(true);
    setError('');
    try { setRiders(await unwrap(supabase.rpc('web_repartidores_activos'))); }
    catch ({ message }) { setError(message); }
    finally { setLoading(false); }
  }

  async function assign(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await unwrap(supabase.rpc('web_asignar_delivery', {
        p_pedido: order.id, p_repartidor: rider, p_direccion: address.trim(),
      }));
      setNotice('Repartidor asignado.');
      await onAssigned?.();
    } catch ({ message }) {
      setError(message);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  if (order.origen === 'kiosco' || !['recoger', 'delivery'].includes(order.tipo_entrega)
    || !['recibido', 'preparando', 'listo'].includes(order.estado)) return null;

  return <details className="staff-dispatch" onToggle={open}>
    <summary>{order.repartidor_id ? 'Cambiar reparto' : 'Asignar reparto'}</summary>
    <form onSubmit={assign}>
      <label>Dirección de entrega<input value={address} onChange={(event) => setAddress(event.target.value)}
        autoComplete="off" required maxLength={250} disabled={saving} /></label>
      <label>Repartidor<select value={rider} onChange={(event) => setRider(event.target.value)}
        disabled={saving || loading || !riders?.length} required>
        <option value="">Selecciona a una persona</option>
        {riders?.map(({ user_id, nombre }) => <option key={user_id} value={user_id}>{nombre}</option>)}
      </select></label>
      {riders?.length === 0 && !error && <p>Invita o activa a un repartidor en Equipo.</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="primary-button" disabled={saving || loading || !rider || !address.trim()}>Guardar reparto</button>
    </form>
  </details>;
}
