import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { dateTime } from './lib/format';
import { supabase, unwrap } from './lib/supabase';

export function KioskHelpQueue() {
  const [requests, setRequests] = useState([]);
  const [failed, setFailed] = useState(false);
  const [marking, setMarking] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const rows = await unwrap(supabase.from('ayuda_kiosco').select('id,creado_en')
          .is('atendido_en', null).gt('creado_en', new Date(Date.now() - 1_800_000).toISOString())
          .order('creado_en').limit(20).abortSignal(controller.signal));
        if (!controller.signal.aborted) { setRequests(rows); setFailed(false); }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => { clearInterval(timer); controller.abort(); };
  }, []);

  async function mark(id) {
    setMarking(id);
    try {
      await unwrap(supabase.from('ayuda_kiosco').update({ atendido_en: new Date().toISOString() })
        .eq('id', id).is('atendido_en', null));
      setRequests((rows) => rows.filter((row) => row.id !== id));
    } catch { setFailed(true); }
    finally { setMarking(null); }
  }

  return <section className="panel" aria-label="Ayuda del kiosco">
    <header><h2><Bell aria-hidden="true" /> Ayuda del kiosco</h2></header>
    <p role="status">{failed ? 'No se pudieron actualizar los avisos. Reintentando…'
      : requests.length ? requests.length + ' solicitudes pendientes' : 'Sin solicitudes pendientes'}</p>
    {requests.length > 0 && <ul>{requests.map(({ id, creado_en }) => <li key={id}>
      Solicitud de ayuda en el kiosco · {dateTime(creado_en)}{' '}
      <button type="button" className="secondary-button" disabled={marking !== null} onClick={() => mark(id)}>Marcar atendida</button>
    </li>)}</ul>}
  </section>;
}
