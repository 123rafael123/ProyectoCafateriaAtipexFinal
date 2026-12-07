import React, { useEffect, useState } from 'react';
import { supabase, unwrap } from './lib/supabase.js';
import { dateTime } from './lib/format.js';
import { salesBounds, salesTimeZone } from './lib/salesReport.js';
import { CalendarDays, Download, Filter, RefreshCw } from 'lucide-react';

const pageSize = 25;
const sources = { pedidos: 'Pedidos', productos: 'Productos e inventario', ventas: 'Ventas',
  mesas_web: 'Mesas', perfiles_web: 'Equipo', promociones_web: 'Promociones', opiniones_web: 'Opiniones',
  sesion: 'Sesiones', turnos_caja_web: 'Turnos de caja' };
const columns = ['Fecha', 'Usuario', 'Acción', 'Área', 'Referencia', 'Detalle'];
const auditDate = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: salesTimeZone });
const detailsLabels = { antes: 'Antes', despues: 'Después', total: 'Total', metodo_pago: 'Método de pago',
  venta_id: 'Venta', tipo_entrega: 'Tipo de entrega', mesa: 'Mesa', cierra_en: 'Fecha de cierre',
  abre_en: 'Fecha de apertura', vendedor_id: 'Responsable', efectivo_contado: 'Efectivo contado',
  efectivo_esperado: 'Efectivo esperado' };

function auditQuery(filters) {
  let query = supabase.from('auditoria_web').select('id,creado_en,actor_id,accion,entidad,entidad_id,detalle');
  if (filters.entity) query = query.eq('entidad', filters.entity);
  if (filters.actor) query = query.eq('actor_id', filters.actor);
  if (filters.action) query = query.ilike('accion', `%${filters.action.replace(/[%_\\]/g, '\\$&')}%`);
  if (filters.from) query = query.gte('creado_en', salesBounds(filters.from, filters.from)[0]);
  if (filters.to) query = query.lt('creado_en', salesBounds(filters.to, filters.to)[1]);
  return query.order('creado_en', { ascending: false }).order('id', { ascending: false });
}

function detailText(value) {
  if (value == null) return '—';
  if (Array.isArray(value)) return value.map(detailText).join(', ');
  if (typeof value === 'object') return Object.entries(value).map(([key, item]) =>
    `${detailsLabels[key] || key.replaceAll('_', ' ')}: ${detailText(item)}`).join(' · ');
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return String(value);
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function AuditPanel({ staff, dashboardRefresh }) {
  const [filters, setFilters] = useState({ entity: '', actor: '', action: '', from: '', to: '' });
  const [from, setFrom] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState({});

  useEffect(() => {
    let active = true;
    setResult({ loading: true });
    unwrap(auditQuery(filters).range(page * pageSize, (page + 1) * pageSize))
      .then((rows) => { if (active) setResult({ rows }); })
      .catch((error) => { if (active) setResult({ error: error.message }); });
    return () => { active = false; };
  }, [filters, page, revision, dashboardRefresh]);

  const actorName = (id) => id ? staff.find((person) => person.user_id === id)?.nombre || id : 'Sin usuario registrado';
  const labelDate = (date) => auditDate.format(new Date(date));

  async function downloadAudit() {
    setExporting(true);
    setExportError('');
    try {
      const lines = [columns.map(csvCell).join(',')];
      const exportEnd = new Date().toISOString();
      const batchSize = 200;
      for (let offset = 0; ; offset += batchSize) {
        const rows = await unwrap(auditQuery(filters).lte('creado_en', exportEnd).range(offset, offset + batchSize - 1));
        lines.push(...rows.map((row) => [labelDate(row.creado_en), actorName(row.actor_id),
          row.accion.replaceAll('_', ' '), sources[row.entidad] || row.entidad, row.entidad_id,
          detailText(row.detalle)].map(csvCell).join(',')));
        if (rows.length < batchSize) break;
      }
      const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'atipax-auditoria.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      setExportError('No se pudo exportar la auditoría. Intenta nuevamente.');
    } finally { setExporting(false); }
  }

  const apply = (event) => {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setPage(0);
    setFilters({ entity: input.get('entity'), actor: input.get('actor'), action: input.get('action').trim(),
      from: input.get('from'), to: input.get('to') });
  };

  return <section className="panel">
    <header><div><h2>Registro de auditoría</h2><p><CalendarDays aria-hidden="true" size={16} /> Hora de Bolivia</p></div>
      <button className="secondary-button" type="button" onClick={downloadAudit} disabled={exporting || result.loading}>
        <Download aria-hidden="true" /> {exporting ? 'Exportando…' : 'Exportar CSV'}
      </button></header>
    <form className="editor" onSubmit={apply}>
      <label>Área<select name="entity"><option value="">Todas</option>{Object.entries(sources).map(([id, label]) =>
        <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Usuario<select name="actor"><option value="">Todos</option>{staff.map((person) =>
        <option key={person.user_id} value={person.user_id}>{person.nombre || person.user_id}</option>)}</select></label>
      <label>Buscar acción<input name="action" maxLength={80} placeholder="Ej. cambio_stock" /></label>
      <label>Desde<input name="from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>Hasta<input name="to" type="date" min={from || undefined} /></label>
      <button className="primary-button"><Filter aria-hidden="true" /> Filtrar</button>
    </form>
    {exportError && <p role="alert">{exportError}</p>}
    {result.loading && <p role="status">Cargando auditoría…</p>}
    {result.error && <p role="alert">{result.error} <button onClick={() => refresh(revision + 1)}>Reintentar</button></p>}
    {result.rows?.length === 0 && <p>No hay eventos con estos filtros.</p>}
    {!!result.rows?.length && <div className="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Área</th><th>Detalle</th></tr></thead>
      <tbody>{result.rows.slice(0, pageSize).map((row) => <tr key={row.id}>
        <td>{labelDate(row.creado_en)}</td>
        <td>{actorName(row.actor_id)}</td>
        <td>{row.accion.replaceAll('_', ' ')}</td><td>{sources[row.entidad] || row.entidad}</td>
        <td><details><summary>Ver evento #{row.id}</summary>
          {row.entidad_id && <p>Referencia: {row.entidad_id}</p>}
          {Object.entries(row.detalle || {}).length ? <dl className="audit-detail">
            {Object.entries(row.detalle).map(([key, value]) => <div key={key}>
              <dt>{detailsLabels[key] || key.replaceAll('_', ' ')}</dt>
              <dd>{['cierra_en', 'abre_en'].includes(key) && value ? dateTime(value) : detailText(value)}</dd>
            </div>)}
          </dl> : <p>No hay datos adicionales para este evento.</p>}
        </details></td>
      </tr>)}</tbody>
    </table></div>}
    <div className="chips">
      <button disabled={!page || result.loading} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page + 1}</span>
      <button disabled={(result.rows?.length || 0) <= pageSize} onClick={() => setPage(page + 1)}>Siguiente</button>
      <button className="audit-refresh" onClick={() => refresh(revision + 1)}><RefreshCw aria-hidden="true" /> Actualizar auditoría</button>
    </div>
  </section>;
}
