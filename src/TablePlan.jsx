import React, { useEffect, useState } from 'react';
import { supabase, unwrap } from './lib/supabase.js';
import { dateTime } from './lib/format.js';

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

export function TablePlan({ tables, groups }) {
  const [reservations, setReservations] = useState([]);
  const [selected, setSelected] = useState([]);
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
    <p>Toca dos o más mesas para reservarlas juntas.</p>
    <div className="table-plan">
      {tables.filter((t) => t.activa && !used.has(t.numero)).map((t) =>
        <button className="table-plan__tile" key={t.numero} aria-pressed={selected.includes(t.numero)}
          onClick={() => setSelected((list) => list.includes(t.numero) ? list.filter((n) => n !== t.numero) : [...list, t.numero])}>
          <TableDrawing label={t.numero} seats={t.capacidad} />
          <strong>Mesa {t.numero}</strong><span>{t.capacidad} personas</span>
          <span className={groups.get(t.numero)?.length ? 'salon-status salon-status--busy' : 'salon-status'}>
            {selected.includes(t.numero) ? 'Seleccionada' : groups.get(t.numero)?.length ? 'Ocupada' : 'Libre'}
          </span>
        </button>)}
      {merged.map((r) => {
        const seats = tables.filter((t) => r.mesas.includes(t.numero)).reduce((sum, t) => sum + t.capacidad, 0);
        const numbers = r.mesas.join(' + ');
        const state = r.ocupada ? now >= Date.parse(r.fin) ? 'Fuera de horario' : 'Ocupada' : 'Reservada';
        return <article className="table-plan__tile table-plan__joined" key={r.id}>
          <div className="salon-joined-figure" title={numbers}>
            <TableDrawing label={numbers} joined seats={seats} />
          </div>
          <div className="salon-joined-info">
            <span className={r.ocupada ? 'salon-status salon-status--busy' : 'salon-status salon-status--reserved'}>{state}</span>
            <strong>Mesas {numbers}</strong>
            <span>{seats} personas</span>
            <small>Hasta {dateTime(r.fin)}</small>
          </div>
          <div className="salon-joined-actions">
            {!r.ocupada && <button className="salon-occupy" disabled={busy}
              onClick={() => change({ p_accion: 'ocupar', p_id: r.id })}>Marcar ocupada</button>}
            <button disabled={busy} onClick={() => change({ p_accion: 'liberar', p_id: r.id })}>Liberar y separar</button>
          </div>
        </article>;
      })}
    </div>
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
