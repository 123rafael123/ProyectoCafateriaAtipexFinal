import React, { useEffect, useRef, useState } from 'react';
import { OrderPayment } from './AdminCash';
import { WaiterOrder } from './WaiterOrder';
import { ClipboardList, Plus, X } from 'lucide-react';
import { supabase, unwrap } from './lib/supabase.js';
import { dateTime, money, orderStatus } from './lib/format.js';

const localTime = (time) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short',
}).format(time).replace(' ', 'T');

function TableDrawing({ label, seats, joined = false }) {
  const visibleSeats = Math.min(seats, 16);
  return <span className={`salon-drawing${joined ? ' salon-drawing--joined' : ''}`} aria-hidden="true">
    <span className="salon-chairs">{Array.from({ length: Math.ceil(visibleSeats / 2) }, (_, i) => <i key={i} />)}</span>
    <span className="salon-top">{label}</span>
    <span className="salon-chairs">{Array.from({ length: Math.floor(visibleSeats / 2) }, (_, i) => <i key={i} />)}</span>
  </span>;
}

function TableOrders({ numbers, orders, occupiedSince, account, onClose, onUpdate }) {
  const dialog = useRef(null);
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [round, setRound] = useState(false);
  const [charging, setCharging] = useState(null);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [closing, setClosing] = useState(false);
  const accountId = account?.id;
  const archived = Boolean(account?.cerrada_en);
  const ids = JSON.stringify(orders.map(({ id }) => id));
  const tableNumbers = numbers.join(',');
  const title = (numbers.length > 1 ? 'Mesas ' : 'Mesa ') + numbers.join(' + ');

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      try {
        const openIds = JSON.parse(ids);
        const allRounds = accountId ? await unwrap(supabase.from('pedidos').select('*')
          .eq('cuenta_mesa_id', accountId).neq('estado','cancelado').order('created_at').abortSignal(signal)) : null;
        const delivered = !accountId && occupiedSince ? await unwrap(supabase.from('pedidos')
          .select('id,codigo,created_at,estado,mesa_numero,total')
          .eq('tipo_entrega', 'mesa').eq('estado', 'entregado').gte('created_at', occupiedSince)
          .in('mesa_numero', tableNumbers.split(',').map(Number)).order('created_at').abortSignal(signal)) : [];
        const allIds = allRounds ? allRounds.map(({ id }) => id) : [...new Set([...openIds, ...delivered.map(({ id }) => id)])];
        const items = allIds.length ? await unwrap(supabase.from('pedido_items_web')
          .select('id,pedido_id,nombre,cantidad,subtotal,extras_web').in('pedido_id', allIds).order('id').abortSignal(signal)) : [];
        if (!signal.aborted) setResult({ ids, occupiedSince, accountId, allRounds, delivered, items });
      } catch (error) {
        if (!signal.aborted) setResult({ ids, occupiedSince, accountId, error: error.message });
      }
    };
    load();
    return () => controller.abort();
  }, [ids, occupiedSince, tableNumbers, accountId, revision]);

  const data = result?.ids === ids && result.occupiedSince === occupiedSince && result.accountId === accountId ? result : null;
  const allOrders = data?.allRounds || [...new Map([...(data?.delivered || []), ...orders].map((order) => [order.id, order])).values()];
  const total = allOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const pending = allOrders.filter((order) => !order.pagado_en);
  const balance = pending.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const reload = () => { setRevision((value) => value + 1); onUpdate?.(); };
  const closeAccount = async () => {
    setClosing(true); setActionError('');
    try {
      await unwrap(supabase.rpc('web_cerrar_cuenta_mesa', { p_cuenta: accountId }));
      onUpdate?.(); onClose();
    } catch (error) { setActionError(error.message); }
    finally { setClosing(false); }
  };
  return <dialog ref={dialog} className="salon-orders-dialog" aria-labelledby="salon-orders-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header>
      <div><span><ClipboardList size={18} aria-hidden="true" /> Pedidos de la mesa</span><h2 id="salon-orders-title">{title}</h2></div>
      <button type="button" aria-label="Cerrar pedidos de la mesa" onClick={onClose}><X size={22} /></button>
    </header>
    <div className="salon-orders-dialog__body">
      {!archived && <div className="chips">
        <button type="button" className="secondary-button" onClick={() => setRound(!round)} aria-expanded={round}>
          <Plus size={18} aria-hidden="true" /> Agregar ronda
        </button>
        <button type="button" className="secondary-button" onClick={reload}>Actualizar cuenta</button>
      </div>}
      {archived && <p>Cuenta cerrada el {dateTime(account.cerrada_en)}.</p>}
      {round && <WaiterOrder initialTable={numbers[0]} onClose={() => setRound(false)} onCreated={(code) => {
        setRound(false); setActionMessage('Ronda #' + code + ' enviada.'); reload();
      }} />}
      {actionMessage && <p role="status">{actionMessage}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {!data ? <p role="status">Cargando pedidos…</p> : data.error ? <p role="alert">{data.error}</p>
        : !allOrders.length ? <p>Esta mesa todavía no tiene pedidos registrados.</p>
          : allOrders.map((order) => {
            const items = data.items.filter(({ pedido_id }) => String(pedido_id) === String(order.id));
            return <article key={order.id}>
              <div className="salon-orders-dialog__summary">
                <div><strong>Pedido #{order.codigo || String(order.id).slice(-8)}</strong><small>
                  {dateTime(order.created_at)}{numbers.length > 1 && order.mesa_numero ? ' · Mesa ' + order.mesa_numero : ''}
                </small></div>
                <span className={`status status-${order.estado}`}>{orderStatus[order.estado] || order.estado}</span>
              </div>
              {accountId && <p>{order.pagado_en ? 'Pagado' : 'Pendiente de cobro'}</p>}
              {items.length ? <ul>{items.map((item) => <li key={item.id}>
                <div><strong>{item.cantidad} × {item.nombre}</strong>
                  {item.extras_web?.length > 0 && <small>{item.extras_web.map((extra) => extra.nombre).join(', ')}</small>}
                </div>
                <span>{money(item.subtotal)}</span>
              </li>)}</ul> : <p>Este pedido no tiene productos detallados.</p>}
              {accountId && !archived && !order.pagado_en && (charging === order.id ? <OrderPayment order={order} onPaid={() => {
                setCharging(null); setActionMessage('Cobro registrado.'); reload();
              }} /> : <button type="button" className="secondary-button" onClick={() => setCharging(order.id)}>Cobrar esta ronda</button>)}
            </article>;
          })}
    </div>
    {data && !data.error && (accountId || allOrders.length > 0) && <footer>
      <div>Total <strong>{money(total)}</strong>{accountId && <small>Pendiente de cobro {money(balance)}</small>}</div>
      {accountId && !archived && <button className="primary-button" type="button" onClick={closeAccount}
        disabled={closing || round || pending.length > 0 || allOrders.some(({ estado }) => estado !== 'entregado')}>Cerrar cuenta y liberar</button>}
    </footer>}
    {accountId && !archived && data && !data.error && (pending.length > 0 || allOrders.some(({ estado }) => estado !== 'entregado'))
      && <p className="salon-orders-dialog__close-note">Sirve y cobra todas las rondas para cerrar la cuenta.</p>}
  </dialog>;
}

export function TablePlan({ tables, groups, accounts = [], onInspect }) {
  const [reservations, setReservations] = useState([]);
  const [selected, setSelected] = useState([]);
  const [inspected, setInspected] = useState(null);
  const [history, setHistory] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const toggleHistory = async () => {
    setShowHistory(!showHistory);
    if (showHistory) return;
    setHistory(null); setHistoryError('');
    try { setHistory(await unwrap(supabase.rpc('web_historial_cuentas_mesa'))); }
    catch (error) { setHistoryError(error.message); }
  };
  const [now, setNow] = useState(Date.now);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const rows = await unwrap(supabase.from('reservas_mesas_web').select('*').is('liberada', null)
        .or(`ocupada.eq.true,fin.gt.${new Date().toISOString()}`).order('inicio'));
      setReservations(rows);
    } catch (error) { setMessage(error.code === 'PGRST205' ? 'Falta aplicar la migración de reservas.' : error.message); }
  };
  useEffect(() => {
    load();
    const timer = setInterval(() => { setNow(Date.now()); load(); }, 15000);
    return () => clearInterval(timer);
  }, []);
  const change = async (params) => {
    setBusy(true);
    setMessage('');
    try {
      await unwrap(supabase.rpc('web_reserva_mesas', params));
      setSelected([]);
      setNow(Date.now());
      await load();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };
  const current = reservations.filter((r) => r.ocupada || (Date.parse(r.inicio) <= now && now < Date.parse(r.fin)))
    .sort((a, b) => Number(b.ocupada) - Number(a.ocupada));
  const merged = [];
  const used = new Set();
  for (const r of current) {
    if (r.mesas.some((number) => used.has(number))) continue;
    merged.push(r);
    r.mesas.forEach((number) => used.add(number));
  }
  const accountFor = (numbers) => accounts.find(({ mesas }) => mesas.some((number) => numbers.includes(number)));
  const occupied = (table) => Boolean(table.ocupada_desde || groups.get(table.numero)?.length || accountFor([table.numero]));
  const inspect = (numbers, start) => {
    setInspected({ numbers: accountFor(numbers)?.mesas || numbers, start });
    onInspect?.();
  };
  const reserve = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const inicio = `${form.get('inicio')}:00-04:00`;
    const fin = `${form.get('fin')}:00-04:00`;
    if (Date.parse(fin) <= Date.now()) return setMessage('La hora de término ya pasó. Elige una hora futura.');
    if (Date.parse(inicio) >= Date.parse(fin)) return setMessage('La hora de término debe ser posterior a la de inicio.');
    change({ p_accion: 'reservar', p_mesas: selected, p_inicio: inicio, p_fin: fin });
  };
  const joinNow = () => {
    const time = Date.now();
    change({ p_accion: 'reservar', p_mesas: selected,
      p_inicio: new Date(time - 10000).toISOString(), p_fin: new Date(time + 3600000).toISOString() });
  };
  return <section className="panel">
    <h3>Plano del salón</h3>
    <p>Toca una mesa ocupada para ver sus pedidos o selecciona dos mesas libres para juntarlas.</p>
    <div className="table-plan">
      {tables.filter((t) => t.activa && !used.has(t.numero)).map((t) =>
        <button className="table-plan__tile" key={t.numero} aria-pressed={occupied(t) ? undefined : selected.includes(t.numero)}
          aria-haspopup={occupied(t) ? 'dialog' : undefined}
          onClick={() => occupied(t) ? inspect([t.numero], t.ocupada_desde)
            : setSelected((list) => list.includes(t.numero) ? list.filter((n) => n !== t.numero) : [...list, t.numero])}>
          <TableDrawing label={t.numero} seats={t.capacidad} />
          <strong>Mesa {t.numero}</strong><span>{t.capacidad} personas</span>
          <span className={occupied(t) ? 'salon-status salon-status--busy' : 'salon-status'}>
            {occupied(t) ? 'Ocupada · Ver pedidos' : selected.includes(t.numero) ? 'Seleccionada' : 'Libre'}
          </span>
        </button>)}
      {merged.map((r) => {
        const seats = tables.filter((t) => r.mesas.includes(t.numero)).reduce((sum, t) => sum + t.capacidad, 0);
        const numbers = r.mesas.join(' + ');
        const account = accountFor(r.mesas);
        const hasOrders = Boolean(account) || r.mesas.some((number) => groups.get(number)?.length);
        const state = r.ocupada ? now >= Date.parse(r.fin) ? 'Fuera de horario' : 'Ocupada' : hasOrders ? 'Ocupada' : 'Reservada';
        return <article className="table-plan__tile table-plan__joined" key={r.id}>
          {r.ocupada || hasOrders ? <button type="button" className="salon-joined-figure" aria-haspopup="dialog"
            aria-label={`Ver pedidos de mesas ${numbers}`} onClick={() => inspect(r.mesas, r.inicio)}>
            <TableDrawing label={numbers} joined seats={seats} />
          </button> : <div className="salon-joined-figure" title={numbers}>
            <TableDrawing label={numbers} joined seats={seats} />
          </div>}
          <div className="salon-joined-info">
            <span className={r.ocupada || hasOrders ? 'salon-status salon-status--busy' : 'salon-status salon-status--reserved'}>{state}</span>
            <strong>Mesas {numbers}</strong>
            <span>{seats} personas</span>
            <small>Hasta {dateTime(r.fin)}</small>
          </div>
          <div className="salon-joined-actions">
            {(r.ocupada || hasOrders) && <button type="button" aria-haspopup="dialog" onClick={() => inspect(r.mesas, r.inicio)}>Ver pedidos</button>}
            {!r.ocupada && <button className="salon-occupy" disabled={busy}
              onClick={() => change({ p_accion: 'ocupar', p_id: r.id })}>Marcar ocupada</button>}
            <button disabled={busy || Boolean(account)} onClick={() => change({ p_accion: 'liberar', p_id: r.id })}>Liberar y separar</button>
          </div>
        </article>;
      })}
    </div>
    <button type="button" className="secondary-button" aria-expanded={showHistory} onClick={toggleHistory}>Historial de cuentas</button>
    {showHistory && <section aria-label="Cuentas cerradas">
      {historyError ? <p role="alert">{historyError}</p> : !history ? <p role="status">Consultando cuentas…</p>
        : history.length === 0 ? <p>Todavía no hay cuentas cerradas.</p>
          : <ul>{history.map((account) => <li key={account.id}>
            <button type="button" className="secondary-button" onClick={() => setInspected({ numbers: account.mesas, archived: account })}>
              Mesas {account.mesas.join(' + ')} · {dateTime(account.cerrada_en)}
            </button>
          </li>)}</ul>}
    </section>}
    {inspected && <TableOrders key={inspected.numbers.join(',')} numbers={inspected.numbers}
      occupiedSince={inspected.start} account={inspected.archived || accountFor(inspected.numbers)} onUpdate={onInspect}
      orders={inspected.numbers.flatMap((number) => groups.get(number) || [])}
      onClose={() => setInspected(null)} />}
    {selected.length > 0 && <form className="editor" onSubmit={reserve}>
      <strong className="full">Mesas {selected.join(' + ')} · hora de Bolivia</strong>
      <label>Desde<input name="inicio" type="datetime-local" defaultValue={localTime(Date.now())} required /></label>
      <label>Hasta<input name="fin" type="datetime-local" defaultValue={localTime(Date.now() + 3600000)} required /></label>
      <button className="primary-button" type="button" disabled={busy || selected.length < 2} onClick={joinNow}>Juntar ahora · 1 hora</button>
      <button className="secondary-button" disabled={busy || selected.length < 2}>Reservar horario</button>
    </form>}
    {reservations.some((r) => !merged.includes(r)) && <ul>
      {reservations.filter((r) => !merged.includes(r)).map((r) => <li key={r.id}>
        Mesas {r.mesas.join(' + ')} · {dateTime(r.inicio)} a {dateTime(r.fin)}{' '}
        <button disabled={busy} onClick={() => change({ p_accion: 'liberar', p_id: r.id })}>Cancelar reserva</button>
      </li>)}
    </ul>}
    {message && <p role="alert">{message}</p>}
  </section>;
}
